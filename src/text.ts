/** House casing: the first letter of every word is capital. Other letters are left as typed. */
export const titleCase = (text: string) => text.replace(/(^|\s)(\S)/g, (_, space: string, letter: string) => space + letter.toUpperCase());
