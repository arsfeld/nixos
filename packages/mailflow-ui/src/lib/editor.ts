// Tiptap wrapper. Loaded lazily (Editor.svelte `import()`s it) so the reading UI
// never downloads ProseMirror. The schema is the sanitiser: anything it does not
// model (script, style, form, event handlers, javascript: links) is dropped on parse.
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';

export type EditorCommand = 'bold' | 'italic' | 'bulletList' | 'orderedList' | 'blockquote';

export interface EditorHandle {
  setContent(html: string): void;
  getHTML(): string;
  focus(): void;
  destroy(): void;
  run(cmd: EditorCommand): void;
  selectAll(): void;
  setLink(href: string | null): void;
  isActive(name: string): boolean;
}

export function createEditor(el: HTMLElement, o: { content: string; placeholder: string; onUpdate: (html: string) => void }): EditorHandle {
  const editor = new Editor({
    element: el,
    content: o.content,
    extensions: [
      StarterKit.configure({
        link: { openOnClick: false, autolink: true, protocols: ['http', 'https', 'mailto'] },
      }),
      Placeholder.configure({ placeholder: o.placeholder }),
    ],
    onUpdate: ({ editor }) => o.onUpdate(editor.getHTML()),
  });
  const chain = () => editor.chain().focus();
  return {
    // emitUpdate false: programmatic changes are not user edits.
    setContent: (html) => void editor.commands.setContent(html, { emitUpdate: false }),
    getHTML: () => editor.getHTML(),
    focus: () => void editor.commands.focus(),
    destroy: () => editor.destroy(),
    run(cmd) {
      switch (cmd) {
        case 'bold': chain().toggleBold().run(); break;
        case 'italic': chain().toggleItalic().run(); break;
        case 'bulletList': chain().toggleBulletList().run(); break;
        case 'orderedList': chain().toggleOrderedList().run(); break;
        case 'blockquote': chain().toggleBlockquote().run(); break;
      }
    },
    selectAll: () => void editor.commands.selectAll(),
    setLink(href) {
      if (href) chain().extendMarkRange('link').setLink({ href }).run();
      else chain().extendMarkRange('link').unsetLink().run();
    },
    isActive: (name) => editor.isActive(name),
  };
}
