/**
 * In-app crash and freeze diagnostics.
 *
 * No computer is needed: the logger records what the app was doing, saves the
 * report on the phone, uploads it to the Worker when the internet is back, and
 * shows a Report ID the owner can send back.
 *
 * Freeze watchdog: a heartbeat ticks every second on the JS thread. On return
 * from the background the first heartbeat must arrive within 5 seconds; a
 * heartbeat gap while the app is active is also a freeze. A hard native ANR
 * that never returns to JS cannot be recorded by JS itself; the report from
 * the last healthy tick is still on disk.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Platform, AppState } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { API_BASE_URL, isApiConfigured } from '@/lib/config';
import { appendBreadcrumb, evaluateHeartbeat } from '@/lib/diagnosticsPure';

export const HEARTBEAT_MS = 1000;
export const FREEZE_THRESHOLD_MS = 5000;
export const MAX_BREADCRUMBS = 50;
export const MAX_REPORTS = 5;

export type Breadcrumb = {
  at: string;
  action: string;
  data?: Record<string, unknown>;
};

export type DiagnosticReport = {
  reportId: string;
  kind: 'freeze' | 'crash' | 'manual';
  createdAt: string;
  detectedAt: string;
  durationMs: number;
  message: string;
  stack: string;
  screen: string;
  appVersion: string;
  androidVersion: string;
  deviceModel: string;
  deviceName: string;
  platform: string;
  memoryLevel: string;
  breadcrumbs: Breadcrumb[];
  sent: boolean;
  notified: boolean;
};

export type DiagnosticsNotice = {
  title: string;
  reportId: string;
};

type Listener = () => void;

const KEYS = {
  breadcrumbs: 'esogram.diagnostics.breadcrumbs.v1',
  reports: 'esogram.diagnostics.reports.v1',
  pendingFile: 'esogram-diagnostics-pending.json',
  journalFile: 'esogram-diagnostics-journal.json',
};

export type ResumeDiagnostic = {
  awayMs: number;
  bucket: string;
  appVersion: string;
  androidVersion: string;
  screen: string;
};

let started = false;
let breadcrumbs: Breadcrumb[] = [];
let reports: DiagnosticReport[] = [];
let currentScreen = '/';
let lastBeat = 0;
let resumeAt = 0;
let backgrounded = false;
let backgroundedAt = 0;
let notice: DiagnosticsNotice | null = null;
let initialized: Promise<void> | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<Listener>();

function nowIso() {
  return new Date().toISOString();
}

function notify() {
  for (const listener of listeners) {
    try { listener(); } catch { /* A stale listener must not stop the logger. */ }
  }
}

function readMemoryLevel(): string {
  try {
    const perf = (globalThis as unknown as { performance?: { memory?: { usedJSHeapSize?: number; jsHeapSizeLimit?: number } } }).performance;
    const memory = perf?.memory;
    if (memory?.usedJSHeapSize && memory.jsHeapSizeLimit) {
      const usedMb = Math.round(memory.usedJSHeapSize / 1048576);
      const limitMb = Math.round(memory.jsHeapSizeLimit / 1048576);
      return `${usedMb}MB / ${limitMb}MB`;
    }
  } catch { /* Not available on this engine. */ }
  return 'unknown';
}

function deviceFacts() {
  const version = Constants.expoConfig?.version ?? '1.0.0';
  const build = Constants.nativeBuildVersion ?? String(Constants.expoConfig?.android?.versionCode ?? '');
  return {
    appVersion: build ? `${version} (${build})` : version,
    androidVersion: Platform.OS === 'android' ? String(Platform.Version) : `${Platform.OS} ${String(Platform.Version)}`,
    deviceModel: Device.modelName ?? Device.deviceName ?? 'unknown',
    deviceName: Device.deviceName ?? 'unknown',
    platform: Platform.OS,
  };
}

function newReportId() {
  const part = Math.random().toString(16).slice(2, 6) + Date.now().toString(16).slice(-4);
  return `DG-${part.toUpperCase()}`;
}

function persistBreadcrumbs() {
  void AsyncStorage.setItem(KEYS.breadcrumbs, JSON.stringify(breadcrumbs)).catch(() => {});
  // A synchronous phone journal survives a native resume crash before the
  // async write lands. Keep only the newest small entries; no private content.
  try {
    const dir = new Directory(Paths.document, 'diagnostics');
    if (!dir.exists) dir.create({ intermediates: true });
    const file = new File(dir, KEYS.journalFile);
    file.write(JSON.stringify(breadcrumbs.slice(-12)));
  } catch { /* The async copy still exists. */ }
}

function readJournalBreadcrumbs(): Breadcrumb[] {
  try {
    const file = new File(Paths.document, 'diagnostics', KEYS.journalFile);
    if (!file.exists) return [];
    const text = file.textSync();
    if (text.length > 60_000) return [];
    const parsed: unknown = JSON.parse(text);
    return Array.isArray(parsed) ? (parsed as Breadcrumb[]).filter((item) => item && typeof item.action === 'string') : [];
  } catch {
    return [];
  }
}

function persistReports() {
  const json = JSON.stringify(reports);
  void AsyncStorage.setItem(KEYS.reports, json).catch(() => {});
  // A synchronous phone file survives a fatal crash that ends the process
  // before the async write finishes.
  try {
    const dir = new Directory(Paths.document, 'diagnostics');
    if (!dir.exists) dir.create({ intermediates: true });
    const file = new File(dir, KEYS.pendingFile);
    file.write(json);
  } catch { /* Storage unavailable: AsyncStorage still holds the report. */ }
}

function readReportsFile(): DiagnosticReport[] {
  try {
    const file = new File(Paths.document, 'diagnostics', KEYS.pendingFile);
    if (!file.exists) return [];
    const parsed: unknown = JSON.parse(file.textSync());
    return Array.isArray(parsed) ? (parsed as DiagnosticReport[]).filter((item) => item && item.reportId) : [];
  } catch {
    return [];
  }
}

function logFilePath() {
  try {
    const dir = new Directory(Paths.document, 'diagnostics');
    if (!dir.exists) dir.create({ intermediates: true });
    return new File(dir, 'esogram-diagnostics.log');
  } catch {
    return null;
  }
}

function makeReport(kind: DiagnosticReport['kind'], message: string, stack: string, durationMs = 0): DiagnosticReport {
  const at = nowIso();
  return {
    reportId: newReportId(),
    kind,
    createdAt: at,
    detectedAt: at,
    durationMs,
    message,
    stack,
    screen: currentScreen,
    ...deviceFacts(),
    memoryLevel: readMemoryLevel(),
    breadcrumbs: breadcrumbs.slice(),
    sent: false,
    notified: false,
  };
}

function saveReport(report: DiagnosticReport) {
  reports = [report, ...reports.filter((item) => item.reportId !== report.reportId)].slice(0, MAX_REPORTS);
  persistReports();
}

async function uploadReport(report: DiagnosticReport): Promise<boolean> {
  if (!isApiConfigured) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`${API_BASE_URL}/api/diagnostics`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        report_id: report.reportId,
        kind: report.kind,
        created_at: report.createdAt,
        detected_at: report.detectedAt,
        duration_ms: report.durationMs,
        message: report.message.slice(0, 2000),
        stack: report.stack.slice(0, 20000),
        screen: report.screen,
        app_version: report.appVersion,
        android_version: report.androidVersion,
        device_model: report.deviceModel,
        device_name: report.deviceName,
        platform: report.platform,
        memory_level: report.memoryLevel,
        breadcrumbs: report.breadcrumbs.slice(-MAX_BREADCRUMBS),
        threads: [
          `main/JS thread: ${report.kind === 'freeze' ? `no heartbeat for ${report.durationMs} ms` : 'reported error'}`,
          ...(report.stack ? [report.stack] : []),
        ].join('\n'),
      }),
    });
    if (!response.ok) return false;
    const data = (await response.json().catch(() => ({}))) as { report_id?: string; reportId?: string };
    const serverId = data.reportId ?? data.report_id;
    if (serverId && serverId !== report.reportId) report.reportId = serverId;
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Upload every unsent report, oldest last. Never throws. */
export async function flushDiagnostics(): Promise<void> {
  if (!isApiConfigured) return;
  for (const report of reports.slice()) {
    if (report.sent) continue;
    const ok = await uploadReport(report);
    if (!ok) continue;
    report.sent = true;
    if (report.kind !== 'manual' && !report.notified) {
      report.notified = true;
      notice = {
        title: report.kind === 'crash' ? 'Crash report sent' : 'Freeze report sent',
        reportId: report.reportId,
      };
    }
    persistReports();
    notify();
  }
}

/** Record one action with its time. Keeps the newest 50. */
export function track(action: string, data?: Record<string, unknown>): void {
  const entry: Breadcrumb = { at: nowIso(), action, data: { screen: currentScreen, memory: readMemoryLevel(), ...data } };
  breadcrumbs = appendBreadcrumb(breadcrumbs, entry, MAX_BREADCRUMBS);
  persistBreadcrumbs();
}

export function setDiagnosticScreen(screen: string): void {
  if (screen === currentScreen) return;
  currentScreen = screen;
  track('screen_opened', { screen });
}

export function getCurrentScreen(): string {
  return currentScreen;
}

/** Safe, non-private facts attached to resume marks and crash reports. */
export function resumeFacts(awayMs: number, bucket: string): ResumeDiagnostic {
  const facts = deviceFacts();
  return {
    awayMs: Math.max(0, Math.round(Number.isFinite(awayMs) ? awayMs : 0)),
    bucket: String(bucket || 'unknown'),
    appVersion: facts.appVersion,
    androidVersion: facts.androidVersion,
    screen: currentScreen,
  };
}

/** Called before first-frame resume work so a native resume crash is visible next open. */
export function trackResumeStarted(awayMs: number, bucket: string): void {
  track('resume_started', resumeFacts(awayMs, bucket) as unknown as Record<string, unknown>);
}

export function trackResumeFrame(awayMs: number, bucket: string): void {
  track('resume_frame', resumeFacts(awayMs, bucket) as unknown as Record<string, unknown>);
}

function recordFreeze(durationMs: number, source: string) {
  const stack = new Error(`watchdog: ${source} (${durationMs} ms without a tick)`).stack ?? '';
  const report = makeReport(
    'freeze',
    `Freeze on ${source}: JS thread did not respond for ${Math.round(durationMs)} ms`,
    stack,
    Math.round(durationMs)
  );
  track('freeze_detected', { durationMs: Math.round(durationMs), source, reportId: report.reportId });
  report.breadcrumbs = breadcrumbs.slice();
  saveReport(report);
  notify();
  void uploadReport(report).then((ok) => {
    if (!ok) return;
    report.sent = true;
    if (!report.notified) {
      report.notified = true;
      notice = { title: 'Freeze report sent', reportId: report.reportId };
    }
    persistReports();
    notify();
  });
}

/** Record a crash (caught error or global JS error). Saved synchronously first. */
export function recordCrash(error: unknown, source = 'error_boundary'): DiagnosticReport {
  const err = error instanceof Error ? error : new Error(typeof error === 'string' ? error : JSON.stringify(error ?? 'Unknown error'));
  const report = makeReport('crash', `${source}: ${err.message || err.name || 'Unknown error'}`, err.stack ?? '');
  track('crash_recorded', { source, reportId: report.reportId });
  report.breadcrumbs = breadcrumbs.slice();
  saveReport(report);
  notify();
  void uploadReport(report).then((ok) => {
    if (!ok) return;
    report.sent = true;
    if (!report.notified) {
      report.notified = true;
      notice = { title: 'Crash report sent', reportId: report.reportId };
    }
    persistReports();
    notify();
  });
  return report;
}

/**
 * Manual "Send diagnostics": builds a report with the full log, uploads it
 * when online, and returns the Report ID plus a readable log for copy/share.
 */
export async function sendDiagnostics(): Promise<{
  ok: boolean;
  uploaded: boolean;
  reportId: string;
  log: string;
  message: string;
}> {
  track('send_diagnostics_tapped');
  const report = makeReport('manual', 'Diagnostics requested from Help', '');
  saveReport(report);
  const uploaded = await uploadReport(report);
  if (uploaded) {
    report.sent = true;
    persistReports();
    notify();
  } else {
    void flushDiagnostics();
  }
  const log = getDiagnosticsLogText(report.reportId);
  writeLogFile(log);
  return {
    ok: true,
    uploaded,
    reportId: report.reportId,
    log,
    message: uploaded
      ? `Report ${report.reportId} sent.`
      : `Saved on this phone as ${report.reportId}. It uploads when the internet is back.`,
  };
}

function writeLogFile(log: string) {
  try {
    const file = logFilePath();
    if (file) {
      if (file.exists) file.delete();
      file.write(log);
    }
  } catch { /* The log is still returned as text. */ }
}

/** Full log text for copy, share or the help screen. */
export function getDiagnosticsLogText(reportId?: string): string {
  const facts = deviceFacts();
  const lines: string[] = [
    'Esogram diagnostics log',
    `Generated: ${nowIso()}`,
    reportId ? `Report ID: ${reportId}` : 'Report ID: (not sent yet)',
    `App: ${facts.appVersion}`,
    `Device: ${facts.deviceModel} (${facts.platform} ${facts.androidVersion})`,
    `Memory: ${readMemoryLevel()}`,
    `Last screen: ${currentScreen}`,
    '',
    `Last ${breadcrumbs.length} actions:`,
    ...breadcrumbs.map((item) => `${item.at}  ${item.action}  ${JSON.stringify(item.data ?? {})}`),
    '',
    'Reports:',
  ];
  for (const report of reports) {
    lines.push(
      `--- ${report.kind} ${report.reportId} at ${report.createdAt} (${report.sent ? 'uploaded' : 'on phone'}) ---`,
      `screen: ${report.screen}  durationMs: ${report.durationMs}  app: ${report.appVersion}`,
      `device: ${report.deviceModel} / ${report.platform} ${report.androidVersion}  memory: ${report.memoryLevel}`,
      `message: ${report.message}`,
      report.stack || '(no stack)'
    );
  }
  return lines.join('\n');
}

export function getDiagnosticsState() {
  return {
    screen: currentScreen,
    memory: readMemoryLevel(),
    device: deviceFacts(),
    breadcrumbs: breadcrumbs.slice(),
    reports: reports.slice(),
    notice,
    lastReportId: reports[0]?.reportId ?? null,
    lastSentReportId: reports.find((item) => item.sent)?.reportId ?? null,
  };
}

export function clearDiagnosticsNotice(): void {
  notice = null;
  notify();
}

export function subscribeDiagnostics(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Screen focus tracking from Expo Router. */
export function trackScreen(screen: string): void {
  setDiagnosticScreen(screen);
}

/**
 * Start the logger once. Loads saved breadcrumbs and reports, uploads any
 * report left from a previous crash/freeze, and runs the 1 s heartbeat with a
 * 5 s freeze threshold.
 */
export function initDiagnostics(): Promise<void> {
  if (initialized) return initialized;
  started = true;
  initialized = (async () => {
    try {
      const [savedCrumbs, savedReports] = await Promise.all([
        AsyncStorage.getItem(KEYS.breadcrumbs),
        AsyncStorage.getItem(KEYS.reports),
      ]);
      const fromDisk: DiagnosticReport[] = savedReports ? JSON.parse(savedReports) : [];
      const fromFile = readReportsFile();
      const merged = new Map<string, DiagnosticReport>();
      for (const item of [...fromDisk, ...fromFile, ...reports]) {
        if (item?.reportId) merged.set(item.reportId, { ...merged.get(item.reportId), ...item });
      }
      reports = [...merged.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, MAX_REPORTS);
      if (savedCrumbs) {
        const parsed: unknown = JSON.parse(savedCrumbs);
        if (Array.isArray(parsed)) breadcrumbs = [...(parsed as Breadcrumb[]), ...breadcrumbs].slice(-MAX_BREADCRUMBS);
      }
      const journal = readJournalBreadcrumbs();
      if (journal.length) {
        const known = new Set(breadcrumbs.map((item) => `${item.at}|${item.action}`));
        const extra = journal.filter((item) => !known.has(`${item.at}|${item.action}`));
        breadcrumbs = [...breadcrumbs, ...extra].sort((a, b) => a.at.localeCompare(b.at)).slice(-MAX_BREADCRUMBS);
      }
    } catch { /* Start with empty logs if storage is unreadable. */ }

    // The previous session wrote resume_started but never resume_frame. That is
    // the signature of a native crash or freeze during return from background.
    const lastSession = [...breadcrumbs].reverse().find((item) =>
      item.action === 'app_open' || item.action === 'app_foreground' || item.action === 'resume_frame' ||
      item.action === 'resume_started' || item.action === 'app_background');
    if (lastSession?.action === 'resume_started') {
      const data = lastSession.data ?? {};
      const awayMs = typeof data.awayMs === 'number' ? data.awayMs : 0;
      const report = makeReport(
        'crash',
        `resume_process_lost: app ended during return from background (${String(data.bucket ?? 'unknown')})`,
        'No JS stack: the OS ended the process during resume. Last phase: resume_started.',
        awayMs
      );
      if (typeof data.screen === 'string' && data.screen) report.screen = data.screen;
      const crashFacts = deviceFacts();
      report.appVersion = typeof data.appVersion === 'string' ? data.appVersion : crashFacts.appVersion;
      report.androidVersion = typeof data.androidVersion === 'string' ? data.androidVersion : crashFacts.androidVersion;
      track('resume_crash_detected', { reportId: report.reportId, bucket: data.bucket ?? 'unknown' });
      report.breadcrumbs = breadcrumbs.slice();
      saveReport(report);
      notify();
      void uploadReport(report);
    }

    // Surface the Report ID of a report sent after a freeze or crash.
    const unnotified = reports.find((item) => item.sent && !item.notified && item.kind !== 'manual');
    if (unnotified) {
      unnotified.notified = true;
      notice = {
        title: unnotified.kind === 'crash' ? 'Crash report sent' : 'Freeze report sent',
        reportId: unnotified.reportId,
      };
      persistReports();
      notify();
    }
    track('app_open', { appVersion: deviceFacts().appVersion });
    void flushDiagnostics();

    if (Platform.OS === 'web') return;

    installGlobalErrorHandler();
    AppState.addEventListener('change', (state) => {
      const t = Date.now();
      if (state === 'active') {
        const away = backgroundedAt ? t - backgroundedAt : 0;
        backgrounded = false;
        backgroundedAt = 0;
        lastBeat = t;
        resumeAt = t;
        track('app_foreground', { awayMs: away, bucket: away >= 300_000 ? '5min+' : away >= 60_000 ? '1-5min' : away >= 5_000 ? '5-60s' : '<5s', appVersion: deviceFacts().appVersion, androidVersion: deviceFacts().androidVersion });
        // A queued tick that runs late is the signal that the JS thread was
        // blocked while the screen came back.
        setTimeout(() => {
          if (AppState.currentState !== 'active' || !resumeAt) return;
          const waited = Date.now() - resumeAt;
          resumeAt = 0;
          lastBeat = Date.now();
          if (waited > FREEZE_THRESHOLD_MS) recordFreeze(waited, 'return_from_background');
        }, 0);
        return;
      }
      if (state === 'background' || state === 'inactive') {
        if (!backgrounded) {
          backgroundedAt = t;
          track('app_background');
        }
        backgrounded = true;
        resumeAt = 0;
        lastBeat = t;
      }
    });
    backgrounded = AppState.currentState !== 'active';
    backgroundedAt = backgrounded ? Date.now() : 0;
    lastBeat = Date.now();

    if (heartbeatTimer) clearInterval(heartbeatTimer);
    heartbeatTimer = setInterval(() => {
      const t = Date.now();
      const verdict = evaluateHeartbeat({
        now: t,
        active: AppState.currentState === 'active',
        lastBeat,
        resumeAt,
        thresholdMs: FREEZE_THRESHOLD_MS,
      });
      lastBeat = verdict.lastBeat;
      resumeAt = verdict.resumeAt;
      if (verdict.freeze) {
        recordFreeze(verdict.freeze.durationMs, verdict.freeze.source);
        return;
      }
      if (AppState.currentState === 'active' && Math.random() < 0.05) {
        // Refresh the memory breadcrumb now and then without spamming the ring.
        track('memory_level', { memory: readMemoryLevel() });
      }
    }, HEARTBEAT_MS);
  })();
  return initialized;
}

/** Install the JS error recorder synchronously at startup, before async hydration. */
export function installGlobalErrorHandler() {
  const g = globalThis as unknown as {
    ErrorUtils?: {
      getGlobalHandler?: () => (error: unknown, isFatal?: boolean) => void;
      setGlobalHandler?: (handler: (error: unknown, isFatal?: boolean) => void) => void;
    };
  };
  const errorUtils = g.ErrorUtils;
  if (!errorUtils?.setGlobalHandler || (errorUtils as unknown as { __esogramWrapped?: boolean }).__esogramWrapped) return;
  (errorUtils as unknown as { __esogramWrapped?: boolean }).__esogramWrapped = true;
  const previous = errorUtils.getGlobalHandler?.();
  errorUtils.setGlobalHandler((error, isFatal) => {
    try {
      const state = AppState.currentState ?? 'unknown';
      track(isFatal ? 'fatal_js_error' : 'js_error', { appState: state, appVersion: deviceFacts().appVersion });
      recordCrash(error, isFatal ? 'fatal_js_error' : 'js_error');
    } catch { /* Never block the original handler. */ }
    if (previous) previous(error, isFatal);
    else console.error('ESOGRAM CRASH', error);
  });
}

/** Stop timers (tests / hot reload). */
export function stopDiagnosticsForTests(): void {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = null;
  started = false;
  initialized = null;
}

export function isDiagnosticsStarted(): boolean {
  return started;
}

/** For automated lifecycle tests: force a heartbeat-gap check. */
export function simulateHeartbeatGapForTests(gapMs: number): void {
  if (gapMs > FREEZE_THRESHOLD_MS) recordFreeze(gapMs, 'heartbeat_gap');
}
