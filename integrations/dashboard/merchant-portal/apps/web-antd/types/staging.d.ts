export {};

declare global {
  interface Window {
    /**
     * 开启staging环境
     * @returns void
     */
    enableStaging: () => void;
    /**
     * 关闭staging环境
     * @returns void
     */
    disableStaging: () => void;
  }
}
