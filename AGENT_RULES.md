# Agent Rules — Esogram

These rules are mandatory for every task in this repository. Read this file before starting each task and follow it throughout the task.

## 1. Reference only
- Use only the video, screenshots, and instructions supplied by the user as design references.
- Never invent or introduce a design, icon, color, layout, feature, or text.
- If an element is not shown in the reference or explicitly requested, do not add it.
- Do not remove or change existing Esogram functionality or UI that is outside the task.

## 2. One task only
- Work only on the single task and timestamp section specified by the user.
- Limit changes to the files required for that section.
- Do not touch unrelated features or files. If an unrelated change is made, revert it.

## 3. Before coding
Before making code changes, report:
1. The task.
2. The exact video timestamp/section.
3. What the reference shows.
4. The current difference in Esogram.
5. The exact files planned for modification.

If the reference or difference is unclear, do not guess or code. Identify the unclear timestamp and request a clear screenshot. Wait for the user's explicit GO when the difference is unclear.

## 4. Small diff
- Make the minimum code change needed.
- Do not refactor, rename, redesign, or alter nearby screens or unrelated behavior.
- Preserve existing implementation outside the task scope.

## 5. Proof and comparison
- After coding, provide an Esogram screenshot or video showing the same action as the reference timestamp.
- Describe the reference and Esogram result side by side.
- Check position, size, color, and spacing against the reference.
- If there is a mismatch, correct it and compare again before reporting completion.
- Never claim visual verification if the evidence was not captured or cannot be inspected.

## 6. Definition of done
A task is done only when:
- The real-device user flow works.
- There are no dummy buttons or incomplete actions.
- The flow has no bounce, crash, or black screen.
- The changes are pushed to `main`.
- The required deployment and APK build are completed.
- The final report includes the commit hash and verification evidence.

Do not claim a task is done based on words or code changes alone. If a required verification, deployment, or APK build cannot be completed, state exactly what remains incomplete.

## 7. Scope and honesty
- Do not silently expand the task.
- Do not pretend to have seen an unclear frame or performed a test that was not performed.
- Report blockers and uncertainty plainly.
