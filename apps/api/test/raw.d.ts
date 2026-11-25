// `import text from './file?raw'` (Vite): the file's content as a string
declare module '*?raw' {
  const content: string
  export default content
}
