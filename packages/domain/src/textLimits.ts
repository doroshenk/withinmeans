/**
 * H-04: the longest text each input accepts, so that no request can store or send an unbounded
 * string. The web forms use the same numbers as `maxLength`, so the API's message is rare.
 */
export const NAME_MAX_LENGTH = 60;
export const NOTE_MAX_LENGTH = 500;
/** RFC 5321: an address is at most 254 characters. */
export const EMAIL_MAX_LENGTH = 254;
/** Cognito's own limit. */
export const PASSWORD_MAX_LENGTH = 256;
/** An invite token is 43 characters (32 random bytes, base64url); this leaves room. */
export const TOKEN_MAX_LENGTH = 200;
export const TICKER_MAX_LENGTH = 12;
/** The longest IANA zone name is 30 characters. */
export const TIME_ZONE_MAX_LENGTH = 64;

/** The message for text over its limit. */
export function tooLongMessage(maxLength: number): string {
  return `Use ${maxLength} characters or fewer.`;
}
