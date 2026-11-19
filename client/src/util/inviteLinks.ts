/** The path of an invite link, followed by the invite's id */
const INVITEPATH = /\/tournament\/invite\/([A-Za-z0-9_-]+)/;

/**
 * The link to an invite, to put in a message
 * @param inviteId - The invite's id
 * @returns the full link, on this site
 */
export function inviteLink(inviteId: string): string {
  return `${window.location.origin}/tournament/invite/${inviteId}`;
}

/**
 * Finds a tournament invite link in a message
 * @param text - The message's text
 * @returns the invite's id, or null if the message has no invite link
 */
export function findInviteId(text: string): string | null {
  return INVITEPATH.exec(text)?.[1] ?? null;
}
