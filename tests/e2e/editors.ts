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

switch (location.hostname) {
  case 'gemini.google.com':
    new Quill(mount).focus();
    break;
  case 'claude.ai':
    new EditorView(mount, { state: EditorState.create({ schema }) }).focus();
    break;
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
    break;
  }
  default: {
    const textarea = document.createElement('textarea');
    mount.append(textarea);
    textarea.focus();
  }
}
