"use client";

import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef, useState } from "react";

import { api, errorMessage } from "@/lib/api";

type Props = {
  noteId: number;
  content: string;
  onChange: (html: string) => void;
  onError: (message: string) => void;
  onUploadingChange?: (uploading: boolean) => void;
};

export function NoteEditor({ noteId, content, onChange, onError, onUploadingChange }: Props) {
  const imageInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: true }, underline: {} }),
      Image.configure({ allowBase64: false }),
      TaskList,
      TaskItem.configure({ nested: true }),
      TableKit.configure({ table: { resizable: false } }),
    ],
    content,
    immediatelyRender: false,
    editorProps: { attributes: { class: "note-prose", "aria-label": "Содержимое заметки" } },
    onUpdate: ({ editor: current }) => onChange(current.getHTML()),
  });

  useEffect(() => {
    if (editor && editor.getHTML() !== content) editor.commands.setContent(content, { emitUpdate: false });
  }, [content, editor]);

  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => current ? ({
      bold: current.isActive("bold"), italic: current.isActive("italic"), underline: current.isActive("underline"),
      strike: current.isActive("strike"), heading: current.isActive("heading", { level: 2 }),
      bulletList: current.isActive("bulletList"), orderedList: current.isActive("orderedList"),
      taskList: current.isActive("taskList"), blockquote: current.isActive("blockquote"),
      link: current.isActive("link"), codeBlock: current.isActive("codeBlock"), table: current.isActive("table"),
    }) : null,
  });

  function safeLink(raw: string) {
    const candidate = raw.trim();
    if (!candidate) return "";
    const normalized = /^[a-z][a-z0-9+.-]*:/i.test(candidate) ? candidate : `https://${candidate}`;
    try {
      const url = new URL(normalized);
      return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.toString() : null;
    } catch { return null; }
  }

  function setLink() {
    if (!editor) return;
    const previous = editor.getAttributes("link").href as string | undefined;
    const href = window.prompt("Адрес ссылки", previous ?? "https://");
    if (href === null) return;
    if (!href.trim()) editor.chain().focus().extendMarkRange("link").unsetLink().run();
    else {
      const safe = safeLink(href);
      if (!safe) { onError("Введите безопасную ссылку с протоколом http, https или mailto."); return; }
      editor.chain().focus().extendMarkRange("link").setLink({ href: safe, target: "_blank", rel: "noopener noreferrer" }).run();
    }
  }

  function openLink() {
    if (!editor) return;
    const safe = safeLink(String(editor.getAttributes("link").href ?? ""));
    if (!safe) { onError("Эта ссылка имеет неподдерживаемый адрес."); return; }
    const opened = window.open(safe, "_blank", "noopener,noreferrer");
    if (opened) opened.opener = null;
  }

  async function uploadImage(file?: File) {
    if (!file || !editor) return;
    const form = new FormData();
    form.append("image", file);
    setUploading(true);
    onUploadingChange?.(true);
    try {
      const uploaded = await api<{ url: string }>(`/api/notes/${noteId}/images/`, { method: "POST", body: form });
      editor.chain().focus().setImage({ src: uploaded.url, alt: file.name }).run();
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setUploading(false);
      onUploadingChange?.(false);
      if (imageInput.current) imageInput.current.value = "";
    }
  }

  if (!editor) return <div className="note-editor-loading">Подготавливаем редактор…</div>;

  const button = (label: string, action: () => void, isActive = false, text = label) => <button type="button" aria-label={label} aria-pressed={isActive} className={isActive ? "is-active" : ""} onMouseDown={(event) => { event.preventDefault(); action(); }}>{text}</button>;

  return <div className="note-editor-shell">
    <BubbleMenu editor={editor} shouldShow={({ editor: current }) => current.isActive("link")}>
      <div className="note-link-menu" role="toolbar" aria-label="Действия со ссылкой">
        <button type="button" onMouseDown={(event) => { event.preventDefault(); openLink(); }}>Открыть ссылку</button>
        <button type="button" onMouseDown={(event) => { event.preventDefault(); setLink(); }}>Изменить</button>
        <button type="button" onMouseDown={(event) => { event.preventDefault(); editor.chain().focus().extendMarkRange("link").unsetLink().run(); }}>Удалить</button>
      </div>
    </BubbleMenu>
    <div className="note-toolbar" role="toolbar" aria-label="Форматирование текста">
      {button("Жирный", () => editor.chain().focus().toggleBold().run(), active?.bold, "B")}
      {button("Курсив", () => editor.chain().focus().toggleItalic().run(), active?.italic, "I")}
      {button("Подчёркивание", () => editor.chain().focus().toggleUnderline().run(), active?.underline, "U")}
      {button("Зачёркивание", () => editor.chain().focus().toggleStrike().run(), active?.strike, "S")}
      {button("Заголовок", () => editor.chain().focus().toggleHeading({ level: 2 }).run(), active?.heading, "H")}
      {button("Маркированный список", () => editor.chain().focus().toggleBulletList().run(), active?.bulletList, "•")}
      {button("Нумерованный список", () => editor.chain().focus().toggleOrderedList().run(), active?.orderedList, "1.")}
      {button("Чек-лист", () => editor.chain().focus().toggleTaskList().run(), active?.taskList, "☑")}
      {button("Цитата", () => editor.chain().focus().toggleBlockquote().run(), active?.blockquote, "❞")}
      {button("Ссылка", setLink, active?.link, "↗")}
      {button("Блок кода", () => editor.chain().focus().toggleCodeBlock().run(), active?.codeBlock, "</>")}
      {button("Таблица", () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), active?.table, "▦")}
      {button("Изображение", () => imageInput.current?.click(), false, uploading ? "…" : "▧")}
      <input ref={imageInput} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => uploadImage(event.target.files?.[0])}/>
    </div>
    {uploading && <div className="note-upload-status" role="status">Загружаем изображение…</div>}
    <div className="note-editor-scroll"><EditorContent editor={editor}/></div>
  </div>;
}
