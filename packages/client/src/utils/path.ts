export const decodePath = (path: string): string => {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
};

export const removeEndingSplash = (content = ''): string => content.replace(/\/$/u, '');

export const isLinkHttp = (link: string): boolean => /^(?:https?:)?\/\//u.test(link);

// Resolve user-provided widget URLs against the mounting document.
export const resolveHttpUrl = (value: string, base: string): string | undefined => {
  if (typeof value !== 'string' || !value.trim() || /[<>"\r\n\t]/u.test(value)) return undefined;

  try {
    const url = new URL(value, base);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : undefined;
  } catch {
    return undefined;
  }
};
