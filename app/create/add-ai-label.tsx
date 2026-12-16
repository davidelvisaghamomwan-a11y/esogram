/**
 * Add AI label — /create/add-ai-label (new Post flow, MAIN)
 *
 * The old AI label sheet in PostCaption is gone. This route renders the new
 * white AddAILabel screen: Yes (AI Info) / No (no label), info text, blue Save.
 */
import AddAILabel from '@/src/screens/AddAILabel';

export default function AddAILabelRoute() {
  return <AddAILabel />;
}
