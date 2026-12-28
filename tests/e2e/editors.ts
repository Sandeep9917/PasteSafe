// Runs in the fake chat page: the real editor libraries, without the real sites.
import { registerRichText } from '@lexical/rich-text';
import { $createParagraphNode, $getRoot, createEditor } from 'lexical';
import { schema } from 'prosemirror-schema-basic';
import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import Quill from 'quill';

const mount = document.querySelector<HTMLElement>('#editor')!;

// Awkward things real sites do, chosen by the test through the URL.
if (location.hash === '#ignores-scripted-paste') {
  const swallow = (event: Event) => {
    if (event.isTrusted) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  window.addEventListener('paste', swallow, true);
}
if (location.hash === '#rebuilds-text-box') {
  const rebuild = () => {
    const textarea = document.createElement('textarea');
    setTimeout(() => mount.replaceChildren(textarea), 50);
  };
  mount.addEventListener('focusout', rebuild, { once: true });
}

// Sending: Enter or the button moves the text from the editor to #sent.
let readAndClear: () => string;
const send = (event: Event) => {
  event.preventDefault();
  event.stopImmediatePropagation();
  if (location.hash === '#ignores-scripted-send' && !event.isTrusted) return;
  document.querySelector('#sent')!.append(readAndClear());
};
mount.addEventListener('keydown', (event) => event.key === 'Enter' && !event.shiftKey && send(event), true);
document.querySelector('#send')!.addEventListener('click', send);

// Attaching: a file input and a drop zone list what they receive in #files.
async function attach(files: Iterable<File>): Promise<void> {
  for (const file of files) document.querySelector('#files')!.append(`${file.name}: ${await file.text()}\n`);
}
document.querySelector('#file')!.addEventListener('change', (event) => {
  void attach((event.target as HTMLInputElement).files!);
});
for (const type of ['drop', 'paste'] as const) {
  document.addEventListener(type, (event) => {
    const files = [...(event instanceof DragEvent ? event.dataTransfer! : (event as ClipboardEvent).clipboardData!).files];
    if (files.length === 0) return;
    event.preventDefault();
    void attach(files);
  });
}
document.addEventListener('dragover', (event) => event.dataTransfer!.types.includes('Files') && event.preventDefault());

switch (location.hostname) {
  case 'gemini.google.com': {
    const quill = new Quill(mount);
    quill.focus();
    readAndClear = () => {
      const text = quill.getText();
      quill.setText('');
      return text;
    };
    break;
  }
  case 'claude.ai': {
    const view = new EditorView(mount, {
      state: EditorState.create({ schema }),
      handleKeyDown: ({ state, dispatch }, event) => {
        if (event.key !== 'Enter' || !event.shiftKey) return false;
        dispatch(state.tr.replaceSelectionWith(schema.nodes.hard_break.create()));
        return true;
      },
    });
    view.focus();
    readAndClear = () => {
      const { doc } = view.state;
      view.dispatch(view.state.tr.delete(0, doc.content.size));
      return doc.textBetween(0, doc.content.size, '\n', '\n');
    };
    break;
  }
  case 'www.perplexity.ai': {
    const root = document.createElement('div');
    root.contentEditable = 'true';
    root.className = 'lexical';
    mount.append(root);
    const editor = createEditor({
      onError: (error) => {
        throw error;
      },
    });
    registerRichText(editor);
    editor.setRootElement(root);
    editor.update(() => void $getRoot().append($createParagraphNode()).selectEnd(), { discrete: true });
    root.focus();
    readAndClear = () => {
      const text = editor.getEditorState().read(() => $getRoot().getTextContent());
      editor.update(() => void $getRoot().clear().append($createParagraphNode()).selectEnd(), { discrete: true });
      return text;
    };
    break;
  }
  default: {
    const textarea = document.createElement('textarea');
    mount.append(textarea);
    textarea.focus();
    readAndClear = () => {
      const text = textarea.value;
      textarea.value = '';
      return text;
    };
  }
}
