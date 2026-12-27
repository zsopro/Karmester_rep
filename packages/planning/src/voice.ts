export interface VoiceRecognitionAdapter {
  readonly providerId: string;
  readonly supportedLocales: readonly string[];
  start(options: { locale: string; signal?: AbortSignal }): Promise<void>;
  stop(): Promise<string>;
}
export interface VoiceSynthesisAdapter {
  readonly providerId: string;
  readonly supportedLocales: readonly string[];
  speak(text: string, options: { locale: string; signal?: AbortSignal }): Promise<void>;
  cancel(): Promise<void>;
}
export interface VoicePrivacyPolicy {
  userConsent: boolean;
  persistAudio: boolean;
  maxTranscriptCharacters: number;
}
export function validateVoiceSession(
  locale: string,
  adapterLocales: readonly string[],
  policy: VoicePrivacyPolicy
): { allowed: boolean; locale: string; reasons: string[] } {
  const normalized = locale.trim().replace("_", "-").toLowerCase();
  const supported = adapterLocales.some((item) => item.trim().replace("_", "-").toLowerCase() === normalized);
  const reasons: string[] = [];
  if (!policy.userConsent) reasons.push("VOICE_CONSENT_REQUIRED");
  if (policy.persistAudio) reasons.push("AUDIO_PERSISTENCE_DISABLED_BY_DEFAULT");
  if (!Number.isSafeInteger(policy.maxTranscriptCharacters) ||
    policy.maxTranscriptCharacters < 1 || policy.maxTranscriptCharacters > 100_000) {
    reasons.push("INVALID_TRANSCRIPT_LIMIT");
  }
  if (!supported) reasons.push("VOICE_LOCALE_NOT_SUPPORTED");
  return { allowed: reasons.length === 0, locale: normalized, reasons };
}
export function sanitizeTranscript(value: string, maxCharacters: number): string {
  if (!Number.isSafeInteger(maxCharacters) || maxCharacters < 1) throw new Error("INVALID_TRANSCRIPT_LIMIT");
  const normalized = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (!normalized) throw new Error("EMPTY_VOICE_TRANSCRIPT");
  if (normalized.length > maxCharacters) throw new Error("VOICE_TRANSCRIPT_TOO_LONG");
  return normalized;
}
