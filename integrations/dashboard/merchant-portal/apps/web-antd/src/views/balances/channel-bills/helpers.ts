/**
 * 字节 → KB/MB 格式化
 * < 1024 KB 显示 KB；≥ 1024 KB 显示 MB；均保留 1 位小数
 */
export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0.0 KB';
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

/**
 * 从 Content-Disposition 响应头解析下载文件名。
 * 优先取 RFC 5987 的 filename*（支持非 ASCII 的 UTF-8 百分号编码），回退到普通 filename。
 * 解析不到时返回空串，由调用方按需处理。
 */
export function parseContentDispositionFilename(disposition: unknown): string {
  if (typeof disposition !== 'string' || disposition.trim() === '') return '';
  // filename*=UTF-8''%E6%8A%A5%E8%A1%A8.zip （RFC 5987，优先，支持中文等非 ASCII）
  const encoded = /filename\*=[^']*'[^']*'([^;]+)/i.exec(disposition);
  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1].trim());
    } catch {
      // 解码失败则回退到普通 filename
    }
  }
  // filename="报表.zip" 或 filename=报表.zip
  const plain = /filename=("?)([^";]+)\1/i.exec(disposition);
  return plain?.[2]?.trim() ?? '';
}
