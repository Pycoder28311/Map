// The messages of the form rules (zod schemas) in this package, shown under the fields of the
// website's forms. Change the wording or the language here (keep the keys). The website's other
// texts: apps/web/src/lib/texts.ts; your own tables' schemas can use these too (`messages.maxChars(80)`).
export const messages = {
  required: 'This is required',
  enterEmail: 'Enter a valid email',
  enterName: 'Enter your name',
  enterPassword: 'Enter your password',
  minChars: (n: number) => `At least ${n} characters`,
  maxChars: (n: number) => `At most ${n} characters`,
  enterWebAddress: 'Enter a web address starting with https://',
  uploadFile: 'Upload a file',
}
