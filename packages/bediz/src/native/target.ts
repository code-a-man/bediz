export const nativePackages: Record<string, string> = {
  'darwin-arm64': '@code-a-man/bediz-darwin-arm64',
  'darwin-x64': '@code-a-man/bediz-darwin-x64',
  'linux-x64': '@code-a-man/bediz-linux-x64-gnu',
  'linux-arm64': '@code-a-man/bediz-linux-arm64-gnu',
  'linux-x64-musl': '@code-a-man/bediz-linux-x64-musl',
  'linux-arm64-musl': '@code-a-man/bediz-linux-arm64-musl',
  'win32-x64': '@code-a-man/bediz-win32-x64',
}

// Check the running Node process. A Linux host may have both C libraries installed.
export function nativeTarget() {
  const target = `${process.platform}-${process.arch}`
  if (process.platform !== 'linux') return target
  const report = process.report.getReport() as { header: { glibcVersionRuntime?: string } }
  return report.header.glibcVersionRuntime ? target : `${target}-musl`
}
