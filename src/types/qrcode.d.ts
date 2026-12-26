declare module 'qrcode' {
  // Only the default export exists in production builds, because the package is CommonJS.
  const QRCode: {
    toDataURL(text: string, options?: { margin?: number; width?: number }): Promise<string>;
  };
  export default QRCode;
}
