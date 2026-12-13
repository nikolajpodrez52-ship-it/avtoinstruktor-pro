/**
 * `instructor_books.user_id` is the verified Better Auth session id.
 * A phone number, a student name, or any id on the client payload is not a key.
 */
export function sessionBookUserId(sessionUserId: string, clientPayload?: unknown): string {
  void clientPayload;
  if (typeof sessionUserId !== "string" || sessionUserId.trim() === "") {
    throw new Error("Unauthorized");
  }
  return sessionUserId;
}
