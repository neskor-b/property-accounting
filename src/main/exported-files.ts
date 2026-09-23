export type OpenExportedFileOutcome =
  | { readonly status: 'OPENED' }
  | { readonly status: 'REVEALED' }
  | { readonly status: 'REFUSED'; readonly message: string };

/**
 * The three OS favours this module needs, named rather than imported: `electron`'s `shell` and
 * `node:fs` live in the composition root, which already owns them, and keeping them out of here
 * leaves the rule below testable without mocking either one.
 */
export type DesktopFileAccess = {
  readonly fileExists: (filePath: string) => boolean;
  /** Empty string on success, the reason otherwise — `shell.openPath`'s own contract. */
  readonly openFile: (filePath: string) => Promise<string>;
  readonly revealFile: (filePath: string) => void;
};

export type ExportedFiles = {
  /** Called once an export has actually been written, with the path `main` itself chose. */
  readonly remember: (filePath: string) => void;
  readonly open: (filePath: string) => Promise<OpenExportedFileOutcome>;
};

/**
 * The files this session exported, and the only ones the renderer may ask the OS to open.
 *
 * A channel that opened whatever path it was handed would let the renderer launch any file on the
 * disk — exactly the privilege the preload boundary exists to withhold (CLAUDE.md §5). The
 * existing `revealDatabase` closes that hole by taking no argument at all, because there is one
 * path and `main` knows it. An export has many, so this allowlist stands in for that constant:
 * a notification's button names the file that notification is about, and antd stacks them, so
 * remembering only the newest path would make an older button open the wrong file.
 */
export function createExportedFiles(access: DesktopFileAccess): ExportedFiles {
  const written = new Set<string>();
  return {
    remember: (filePath) => {
      written.add(filePath);
    },
    open: async (filePath) => {
      if (!written.has(filePath)) {
        return { status: 'REFUSED', message: 'Цей файл не експортовано в цьому сеансі' };
      }
      if (!access.fileExists(filePath)) {
        return { status: 'REFUSED', message: 'Файла більше немає за цим шляхом' };
      }
      // An unopenable file is an answer, not an exception: the user may have no application for
      // `.xlsx` at all, and showing it in its folder is still the outcome they asked for.
      const failure = await access.openFile(filePath);
      if (failure === '') {
        return { status: 'OPENED' };
      }
      access.revealFile(filePath);
      return { status: 'REVEALED' };
    },
  };
}
