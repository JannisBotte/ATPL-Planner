/** Where the assistant answers (the Cloudflare Worker's address). Empty: the planner shows no assistant. */
export const ASSISTANT_URL: string = import.meta.env?.VITE_ASSISTANT_URL ?? '';
export const assistantAvailable = () => !!ASSISTANT_URL;
