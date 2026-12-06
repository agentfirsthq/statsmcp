const KEY = 'statsmcp.app';
export const lastApp = () => localStorage.getItem(KEY);
export const rememberApp = (app: string) => localStorage.setItem(KEY, app);
