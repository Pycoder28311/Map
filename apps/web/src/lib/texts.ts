// EVERY text the website shows, in one place. To change the wording, or to make the site speak
// another language, edit the values here (keep the keys). Texts with a value inside are functions.
//
// Elsewhere:
//  - the rules of the forms (e.g. "At least 10 characters"): packages/shared/src/messages.ts
//  - the emails: apps/api/src/emails.ts
//  - an API error is shown by its `code` (errors.byCode below); its English `message` is only the
//    last fallback, so every code the site meets should be listed here.
import { site } from '@backendformat/shared'

export const texts = {
  common: {
    home: 'Home',
    loading: 'Loading…',
    signIn: 'Sign in',
    signOut: 'Sign out',
    save: 'Save',
    saving: 'Saving…',
    saved: 'Saved.',
    cancel: 'Cancel',
    remove: 'Remove',
    delete: 'Delete',
    deleting: 'Deleting…',
    confirmDelete: 'Yes, delete',
    loadMore: 'Load more',
    showMoreChoices: 'Show more choices',
    nothingYet: 'Nothing here yet.',
    nothingToChoose: 'Nothing to choose yet.',
    current: '(current)',
    actions: 'Actions',
    yes: 'Yes',
    no: 'No',
    tryAgain: 'Try again',
    goBack: 'Go back',
    email: 'Email',
    password: 'Password',
    name: 'Name',
    backToSignIn: 'Back to login',
    errorCode: (status: number) => `Error ${status}`,
    deleteQuestion: (label: string) => `Delete “${label}”?`,
  },

  home: {
    loggedInAs: 'You are logged in as',
    yourAccount: 'Your account',
  },

  signIn: {
    title: 'Login',
    submit: 'Login',
    signingIn: 'Logging in…',
    noAccount: 'No account yet?',
    createOne: 'Create one',
    forgotPassword: 'Forgot password?',
    withPasskey: 'Login with a passkey',
    withGoogle: 'Continue with Google',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    or: 'Or',
  },

  // Map's: the other ways in, behind "Forgot password?"
  alternatives: {
    title: 'Alternatives',
    withCode: 'Login with email code',
    withCodeInfo: 'We email you a 6-digit code. Type it here to log in, without your password.',
    resetPassword: 'Reset password',
  },

  // Map's email code (EMAIL_CODES): a 6-digit code instead of the password, for an existing account
  emailCode: {
    title: 'Email code',
    unavailable: "Login with an email code isn't available yet.",
    send: 'Send email code',
    sending: 'Sending…',
    sent: (email: string) => `If an account exists for ${email}, we sent it a 6-digit code.`,
    code: '6-digit code',
    digit: (n: number, of: number) => `Digit ${n} of ${of}`,
    notArrived: "Email didn't arrive?",
    sendAgain: 'Send code again',
  },

  signUp: {
    title: 'Create account',
    passwordHint: `Password (${site.account.passwordMin}+ characters)`,
    repeatPassword: 'Repeat password',
    submit: 'Create account',
    haveAccount: 'Have an account?',
    passwordsDiffer: 'The passwords do not match',
  },

  verifyEmail: {
    checkTitle: 'Check your email',
    sentTo: 'We sent a link to',
    openIt: `Open it to confirm your email and sign in. It works for ${site.account.verifyLinkHours} hours.`,
    sendAgain: 'Send the link again',
    sent: 'Sent. Check your inbox (and the spam folder).',
  },

  forgotPassword: {
    title: 'Reset password',
    unavailable: "Password reset isn't available yet.",
    // the same answer whether or not the account exists, so nobody can test which emails are registered
    sent: `If an account exists for this email, we sent it a link to choose a new password. It is valid for ${site.account.resetLinkMinutes} minutes.`,
    submit: 'Send reset link',
    sendAgain: 'Send link again',
  },

  resetPassword: {
    title: 'Reset password',
    newTitle: 'Choose a new password',
    invalidLink: 'This link is invalid or has expired.',
    getNewLink: 'Get a new link',
    newPassword: 'New password',
    repeatNewPassword: 'Repeat new password',
    submit: 'Save new password',
    done: 'Your password was changed and every device was signed out.',
  },

  account: {
    title: 'Your account',
    signedInAs: 'Signed in as',
    admin: ' (admin)',
    adminNeedsPasskey: ' (admin: sign in with your passkey to use admin pages)',
    methods: 'Sign-in methods:',
    methodPassword: 'password',
    profile: 'Profile',
    passwordTitle: 'Password',
    currentPassword: 'Current password',
    newPassword: 'New password',
    signOutOthers: 'Sign out my other devices',
    changePassword: 'Change password',
    passwordChanged: 'Password changed.',
    devices: 'Signed-in devices',
    unknownDevice: 'Unknown device',
    since: 'since',
    thisDevice: ' (this device)',
    signOutAllOthers: 'Sign out all other devices',
    othersSignedOut: 'Other devices signed out.',
    passkeys: 'Passkeys',
    passkeysIntro: 'Sign in with Face ID, a fingerprint or your device PIN instead of a password.',
    passkeysAdmin: ' Admin tools need a passkey sign-in. Add at least two (for example your phone and your computer).',
    passkeyDefaultName: 'Passkey',
    added: 'added',
    synced: ' (synced)',
    noPasskeys: 'No passkeys yet.',
    passkeyName: 'Name (optional)',
    passkeyNamePlaceholder: 'e.g. My phone',
    addPasskey: 'Add a passkey',
    passkeyAdded: 'Passkey added.',
    passkeyRemoved: 'Passkey removed.',
    passwordToRemovePasskey: 'Enter your password to remove this passkey',
    confirmRemovePasskey: 'Remove this passkey?',
    passkeyNeedsRecentSignIn: `Adding or removing a passkey needs a sign-in from the last ${site.session.freshMinutes} minutes.`,
    securityLog: `Security activity (last ${site.securityLog.keepDays} days)`,
    events: {
      sign_up: 'Account created',
      sign_in: 'Signed in',
      sign_in_failed: 'Failed sign-in attempt',
      password_changed: 'Password changed',
      password_reset: 'Password reset',
      email_verified: 'Email confirmed',
      passkey_added: 'Passkey added',
      passkey_removed: 'Passkey removed',
    } as Record<string, string>,
    signOutOrDelete: 'Sign out or delete',
    passwordToDelete: 'Password (to delete your account)',
    deleteNeedsRecentSignIn: `For safety, deleting needs a sign-in from the last ${site.session.freshMinutes} minutes. If it fails, sign out and in again.`,
    confirmDelete: 'Delete your account and all its data? This cannot be undone.',
    deleteAccount: 'Delete my account',
    // Map's: an account made with Google has no password; a reset link sets one (the reset page works while signed in)
    noPasswordYet: 'You sign in with Google, so this account has no password yet. We can email you a link to set one, then you can also sign in with your email.',
    emailMeALink: 'Email me a link',
    linkSent: (email: string) => `Sent to ${email}. The link works for ${site.account.resetLinkMinutes} minutes.`,
    back: 'Back to your profile',
  },

  admin: {
    title: 'Admin',
    needsPasskey: `Admin tools need a passkey sign-in from the last ${site.admin.passkeySessionHours} hours.`,
    signInWithPasskey: 'Sign in with your passkey',
    noPasskeyYet: 'No passkey yet? Add one on',
    accountPage: 'your account page',
    thenSignIn: ', then sign in with it.',
  },

  forms: {
    restored: 'Your unsaved changes were restored.',
    discard: 'Discard',
    noChanges: 'No changes.',
    leaveQuestion: 'You have unsaved changes. Leave this page?',
    leave: 'Leave',
    stay: 'Stay',
  },

  files: {
    off: 'Uploads are off on this site.',
    uploading: ' Uploading…',
    download: 'Download the file',
    chooseImage: 'Choose a JPEG, PNG, WebP or GIF image.',
    chooseDocument: 'Choose a PDF document.',
    chooseAny: 'Choose an image (JPEG, PNG, WebP, GIF) or a PDF.',
    tooLarge: (max: string) => `The file is too large (at most ${max}).`,
    failed: 'The upload failed. Please try again.',
  },

  passkeyDevice: {
    alreadyRegistered: 'This device already has a passkey for this account.',
    cancelled: 'Cancelled.',
    cancelledOrTimedOut: 'Cancelled or timed out.',
    unsupported: 'This device or browser could not create a passkey.',
  },

  botCheck: {
    loadFailed: 'Could not load the bot check',
  },

  /** Whole-page errors, by HTTP status (components/ErrorPage.tsx) */
  // Map's: the page of an address that doesn't exist (components/WrongPath.tsx)
  wrongPath: {
    title: 'Wrong path',
    back: 'Return back',
  },

  errorPages: {
    0: { title: "Can't reach the server", message: 'Check your connection and try again.' },
    400: { title: 'Something is wrong with this address', message: 'Check the link and try again.' },
    401: { title: 'Please sign in', message: 'You need to be signed in to see this page.' },
    403: { title: 'No access', message: "You don't have permission to see this page." },
    // the same page for "doesn't exist" and "not yours": the API answers 404 for both on purpose
    404: { title: 'Page not found', message: "This page doesn't exist, or it was moved or deleted." },
    429: { title: 'Too many requests', message: 'Please wait a moment and try again.' },
    500: { title: 'Something went wrong', message: 'Please try again in a moment.' },
  } as Record<number, { title: string; message: string }>,

  errors: {
    generic: 'Something went wrong. Please try again.',
    network: 'Network error. Please try again.',
    /** API and Better Auth error codes → what the person reads */
    byCode: {
      NETWORK_ERROR: 'Network error. Check your connection and try again.',
      UNAUTHORIZED: 'Please sign in again.',
      FORBIDDEN: "You can't do this.",
      ADMIN_REAUTH_REQUIRED: 'Sign in again with a passkey to continue.',
      NOT_FOUND: "This item doesn't exist any more.",
      ALREADY_EXISTS: 'This already exists.',
      HAS_RELATED_ITEMS: 'This has related items. Remove them first.',
      INVALID_REFERENCE: "A linked item doesn't exist any more.",
      PAYLOAD_TOO_LARGE: 'This is too large.',
      TOO_MANY_REQUESTS: 'Too many attempts. Please wait a minute and try again.',
      FORBIDDEN_ORIGIN: 'Request blocked. Reload the page and try again.',
      // sign-in and account (Better Auth)
      INVALID_EMAIL_OR_PASSWORD: 'Wrong email or password.',
      INVALID_PASSWORD: 'Incorrect password.',
      EMAIL_NOT_VERIFIED: 'Confirm your email first: open the link we sent you.',
      USER_ALREADY_EXISTS: 'An account with this email already exists.',
      USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'An account with this email already exists.',
      PASSWORD_TOO_SHORT: `The password must have at least ${site.account.passwordMin} characters.`,
      PASSWORD_TOO_LONG: `The password must have at most ${site.account.passwordMax} characters.`,
      PASSWORD_COMPROMISED: 'This password appeared in a data leak. Choose another one.',
      INVALID_TOKEN: 'This link is invalid or has expired.',
      INVALID_OTP: 'Wrong code. Check it, or send a new one.',
      OTP_EXPIRED: 'This code has expired. Send a new one.',
      TOO_MANY_ATTEMPTS: 'Too many wrong codes. Send a new one.',
      TOKEN_EXPIRED: 'This link is invalid or has expired.',
      SESSION_EXPIRED: 'Sign in again (within the last few minutes) to do this.',
      SESSION_NOT_FRESH: `Sign in again (within the last ${site.session.freshMinutes} minutes) to change your passkeys.`,
      PASSKEY_SESSION_REQUIRED: 'Sign in with one of your passkeys to add or remove passkeys.',
      BANNED_USER: 'This account has been suspended.',
      MISSING_RESPONSE: 'Complete the bot check first.',
      VERIFICATION_FAILED: 'The bot check failed. Please try again.',
      // uploads
      UNSUPPORTED_FILE_TYPE: 'Only JPEG, PNG, WebP or GIF images and PDF documents.',
      FILE_TOO_LARGE: 'The file is too large.',
      TOO_MANY_FILES: `You can keep at most ${site.uploads.maxFilesPerUser} files. Delete some first.`,
    } as Record<string, string>,
    /** Errors Better Auth puts in the address after a redirect (Google, email links), lower case */
    inAddress: {
      account_not_linked:
        'An account with this email already exists. Sign in with your password first; Google can only be linked to a confirmed email.',
      invalid_token: 'This link is invalid or has expired.',
      token_expired: 'This link is invalid or has expired.',
      access_denied: 'Google sign-in was cancelled.',
      banned: 'This account has been suspended.',
    } as Record<string, string>,
  },
}
