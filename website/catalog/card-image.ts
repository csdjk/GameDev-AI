/** Accept a site-relative asset path or a credential-free HTTPS image URL. */
export function validCardImage(image: string): boolean {
  if (!image || image.length > 2048 || /[\\\s\u0000-\u001f]/u.test(image)) return false;
  try {
    if (/^https:\/\//i.test(image)) {
      const url = new URL(image);
      return !url.username && !url.password;
    }
    const path = decodeURIComponent(image.split(/[?#]/, 1)[0]);
    return Boolean(path) && !path.startsWith("/") && !path.includes("\\") &&
      !path.split("/").includes("..") && !/^[a-z][a-z\d+.-]*:/i.test(path);
  } catch { return false; }
}
