import path from 'path';

/**
 * look: only reads, runs without asking.   change: asks, unless Jarvis may work on its own.
 * risky: always asks.   screen: asks once for each task.   send: always asks, with a picture of the chat.   never: refused.
 */
export type Level = 'look' | 'change' | 'risky' | 'screen' | 'send' | 'never';
export type Args = Record<string, unknown>;
export interface Places { home: string; own: string }

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

/** Full path of what the model wrote: "~", forward slashes and names relative to the home folder are fine. */
export const fullPath = (value: unknown, { home }: Places, p: typeof path.posix = path): string => {
  const text = str(value).replace(/^["']|["']$/g, '').replace(/^~(?=$|[\\/])/, () => home);
  return text ? p.resolve(home, text) : '';
};

/** Keys, passwords and sign-ins, which must not reach an AI service. */
const SECRET = /[\\/]\.(ssh|gnupg|aws|azure|kube|docker)([\\/]|$)|[\\/](login data|cookies|web data|key[34]\.db|logins\.json|local state|wallet\.dat|\.netrc|\.git-credentials|\.npmrc|\.credentials\.json)(-journal)?$|[\\/]microsoft[\\/](credentials|protect|vault)([\\/]|$)|[\\/]id_(rsa|dsa|ecdsa|ed25519)[^\\/]*$|[\\/]\.env[^\\/]*$|\.(pem|ppk|kdbx?|pfx|p12)$/i;
const inside = (file: string, folder: string, p: typeof path.posix) => {
  const way = p.relative(folder.toLowerCase(), file.toLowerCase());
  return !way || (!/^\.\.([\\/]|$)/.test(way) && !p.isAbsolute(way));
};
export const isSecret = (file: string, places: Places, p: typeof path.posix = path) => SECRET.test(file) || inside(file, places.own, p);

/** Files that do something when opened. */
const RUNS = /\.(exe|com|scr|msi|msix|appx|bat|cmd|ps1|psm1|psd1|vbs|vbe|js|jse|wsf|wsh|hta|lnk|url|reg|cpl|jar|py|pyw|msc|scf|inf|dll|sys|iso|img|vhdx?|chm|application|appref-ms|library-ms|settingcontent-ms)[. ]*$/i;
const ordinary = (file: string, places: Places, p: typeof path.posix) =>
  inside(file, places.home, p) && !RUNS.test(file) && !/^(appdata|ntuser)|(^|[\\/])\./i.test(p.relative(places.home, file)) && !file.slice(2).includes(':');

/** Commands that only show something. Everything else, and anything joined or nested, is asked about. */
const SHOWS = new Set(('get-process get-service get-date get-computerinfo get-volume get-disk get-physicaldisk get-psdrive get-netadapter get-netipaddress get-netipconfiguration '
  + 'get-package get-appxpackage get-hotfix get-uptime get-culture get-timezone get-printer get-childitem get-item get-filehash get-acl get-location test-path '
  + 'select-object sort-object measure-object format-table format-list out-string group-object select sort measure ft fl group '
  + 'dir ls systeminfo tasklist ipconfig hostname whoami ver netstat').split(' '));
export const onlyShows = (command: string): boolean =>
  !/[;&`$(){}<>\[\]\r\n@]|\\\\|\/\/|(^|\s)[\/-](release|renew|flushdns|registerdns|setclassid|s)\b/i.test(command)
  && command.split('|').every((part) => SHOWS.has(part.trim().split(/\s+/)[0].toLowerCase()));

export const levelOf = (tool: string, args: Args, places: Places, p: typeof path.posix = path): Level => {
  const file = fullPath(args.path, places, p);
  const network = (f: string) => /^[\\/]{2}/.test(f);
  switch (tool) {
    case 'system_info':
    case 'volume':
    case 'dark':
    case 'music':
      return 'look';
    case 'close': // asks the window to close, so a program can still offer to save
      return 'change';
    case 'play': // asks a video site for a few words
      return str(args.what).length > 150 ? 'risky' : 'look';
    case 'list_folder':
    case 'find_files':
      return network(file) ? 'risky' : 'look';
    case 'read_file':
      return isSecret(file, places, p) ? 'never' : network(file) ? 'risky' : 'look';
    case 'write_file':
    case 'edit_file':
    case 'make_folder':
      return isSecret(file, places, p) ? 'never' : ordinary(file, places, p) ? 'change' : 'risky';
    case 'move': {
      const to = fullPath(args.to, places, p);
      if (isSecret(file, places, p) || isSecret(to, places, p)) return 'never';
      return ordinary(file, places, p) && ordinary(to, places, p) ? 'change' : 'risky';
    }
    case 'delete':
      return isSecret(file, places, p) ? 'never' : 'risky';
    case 'open': {
      const target = str(args.target);
      // A long address can carry what was read on this computer.
      if (/^https?:\/\//i.test(target)) return target.length > 200 ? 'risky' : 'change';
      const opened = fullPath(target, places, p);
      if (!/[\\/]/.test(target) && !RUNS.test(target)) return 'change'; // the name of a program in the Start menu
      return ordinary(opened, places, p) ? 'change' : 'risky';
    }
    case 'run':
      return onlyShows(str(args.command)) ? 'look' : 'risky';
    case 'telegram_send':
    case 'publish':
      return 'send';
    case 'copy_files': {
      const files = Array.isArray(args.paths) ? args.paths.map((f) => fullPath(f, places, p)) : [];
      return files.some((f) => isSecret(f, places, p)) ? 'never' : files.some(network) ? 'risky' : 'screen';
    }
    case 'telegram_open':
    case 'screenshot':
    case 'type': // also how a file is named in a dialog
      return /[\\/]/.test(str(args.text)) && !/\n/.test(str(args.text)) && isSecret(fullPath(args.text, places, p), places, p) ? 'never' : 'screen';
    case 'click':
    case 'keys':
      return 'screen';
    default:
      return 'never';
  }
};
