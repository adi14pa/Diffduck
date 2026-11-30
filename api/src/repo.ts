export interface RepoFile {
  path: string;
  content: string;
}


export const filesToDiff = (files: RepoFile[]) =>
  files
    .map((f) => {
      const lines = f.content.split("\n");
      return (
        `diff --git a/${f.path} b/${f.path}\n@@ -0,0 +1,${lines.length} @@\n` +
        lines.map((l) => "+" + l).join("\n")
      );
    })
    .join("\n");
