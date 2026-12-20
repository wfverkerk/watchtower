/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare module 'virtual:copy-usage' {
  const usages: Record<string, string[]>
  export default usages
}

declare const __BUILD_ID__: string
