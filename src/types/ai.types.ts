export interface ClaudeMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ClaudeRequest {
  model: string;
  max_tokens: number;
  system: string;
  messages: ClaudeMessage[];
  temperature?: number;
}

export interface ClaudeResponseContentBlock {
  type: string;
  text?: string;
}

export interface ClaudeResponse {
  id: string;
  model: string;
  content: ClaudeResponseContentBlock[];
  stop_reason?: string;
  usage?: { input_tokens: number; output_tokens: number };
}
