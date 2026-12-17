/**
 * Plain-language messages for Amazon Cognito errors, shared by the website's
 * sign-in routes and the Android app so both say the same thing.
 */
const FRIENDLY: Record<string, string> = {
  NotAuthorizedException: "Incorrect email or password.",
  UserNotFoundException: "Incorrect email or password.",
  UserNotConfirmedException: "Confirm your email first — enter the code we sent you.",
  UsernameExistsException: "An account with this email already exists. Sign in instead.",
  CodeMismatchException: "That code is not right. Check the email and try again.",
  ExpiredCodeException: "That code has expired. Request a new one.",
  InvalidPasswordException: "Password needs at least 10 characters with upper- and lower-case letters and a digit.",
  LimitExceededException: "Too many attempts. Wait a minute and try again.",
  TooManyRequestsException: "Too many attempts. Wait a minute and try again.",
  InvalidParameterException: "Check the email and password format.",
};

/** The error code from a Cognito error body (`__type` may be prefixed with a namespace). */
export function cognitoErrorCode(body: unknown): string {
  const type = body && typeof body === "object" ? (body as Record<string, unknown>).__type : undefined;
  return String(type ?? "Error").split("#").pop() ?? "Error";
}

export function friendlyCognitoMessage(code: string): string {
  return FRIENDLY[code] ?? "Sign-in service error. Try again.";
}
