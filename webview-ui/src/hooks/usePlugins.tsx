import { MermaidEditor } from '@/components/MermaidEditor';
import { Toolbar } from '@/components/Toolbar';
import { commentInsertionPlugin } from '@/components/plugins/commentInsertionPlugin';
import { customSearchPlugin } from '@/components/plugins/customSearchPlugin';
import { commentsPlugin } from '@/components/plugins/directives';
import { emojiShortcodePlugin } from '@/components/plugins/emojiShortcodePlugin';
import { frontmatterPlugin } from '@/components/plugins/frontmatter';
import { DirectiveService } from '@/services/directive';
import { CommentWithAnchor, FontFamily, WebviewMessage } from '@/types';
import { createCommentDirectiveDescriptor, genericDirectiveDescriptor } from '@/utils/createCommentDirectiveDescriptor';
import {
  postBookViewMarginVerticalSetting,
  postBookViewMarginHorizontalSetting,
  postBookViewPageHeightSetting,
  postBookViewPageNumberPositionSetting,
  postBookViewPresetSetting,
  postBookViewSetting,
  postBookViewShowPageBoundariesSetting,
  postBookViewPageWidthSetting,
  postDirtyState,
  postFontSetting,
  postFontSizeSetting,
  postImageUri,
  postTextAlignSetting,
} from '@/utils/extensionMessaging';
import { createPageOverlay, destroyPageOverlay, overlayExists, setPosition, setPageHeight, setMargins } from '@/components/BookPageOverlay';
import { logger } from '@/utils/logger';
import {
  AdmonitionDirectiveDescriptor,
  CodeMirrorEditor,
  MDXEditorMethods,
  RealmPlugin,
  codeBlockPlugin,
  codeMirrorPlugin,
  diffSourcePlugin,
  headingsPlugin,
  imagePlugin,
  linkDialogPlugin,
  linkPlugin,
  listsPlugin,
  markdownShortcutPlugin,
  quotePlugin,
  tablePlugin,
  thematicBreakPlugin,
  toolbarPlugin,
} from '@mdxeditor/editor';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const pendingPasteSourceUris: string[] = [];

const IMAGE_EXT_RE = /\.(?:png|jpe?g|gif|svg|webp|avif|bmp|ico)(?:[?#].*)?$/i;

const uriBasename = (uri: string): string => {
  try {
    const last = uri.split('/').pop() ?? '';
    return decodeURIComponent(last);
  } catch {
    return '';
  }
};

const collectImageFileUrisFromClipboard = (clipboardData: DataTransfer): string[] => {
  const result: string[] = [];
  const seen = new Set<string>();
  const push = (candidate: string | undefined) => {
    if (!candidate) return;
    const trimmed = candidate.trim();
    if (!trimmed || /[\r\n]/.test(trimmed) || seen.has(trimmed)) return;
    if (!IMAGE_EXT_RE.test(trimmed)) return;
    seen.add(trimmed);
    result.push(trimmed);
  };

  const uriList = clipboardData.getData('text/uri-list');
  if (uriList) {
    uriList.split(/\r?\n/).forEach(line => {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('#')) {
        push(trimmed);
      }
    });
  }

  push(clipboardData.getData('text/plain'));

  return result;
};

const encodeImagePathForMarkdown = (p: string): string =>
  p
    .split('/')
    .map(seg => encodeURIComponent(seg).replace(/%2F/gi, '/'))
    .join('/');

const requestImageUri = (
  data: string | ArrayBuffer | undefined,
  filename: string | undefined,
  sourceUri: string | undefined,
): Promise<string> => {
  const requestId = `img-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return new Promise(resolve => {
    const handle = (event: MessageEvent<WebviewMessage>) => {
      if (event.data.command === 'imageUri' && event.data.requestId === requestId) {
        window.removeEventListener('message', handle);
        resolve(event.data.uri ?? '');
      }
    };
    window.addEventListener('message', handle);
    postImageUri(data, filename, sourceUri, requestId);
  });
};

interface UsePluginsProps {
  defaultFont: FontFamily;
  bookView: boolean;
  bookViewMarginHorizontal: string;
  bookViewPageWidth: string;
  bookViewPageHeight: string;
  bookViewShowPageBoundaries: boolean;
  bookViewMarginVertical: string;
  bookViewPageNumberPosition?: 'left' | 'center' | 'right';
  currentViewMode: 'rich-text' | 'source' | 'diff';
  focusedCommentId: string | null;
  fontSize: number;
  handleViewModeChange: (mode: 'rich-text' | 'source' | 'diff') => void;
  isDarkTheme: boolean;
  pendingComment: {
    comment: string;
    commentId: string;
    selectedText: string;
    strategy: 'inline' | 'container';
  } | null;
  textAlign: string;
  setPendingComment: (
    comment: {
      comment: string;
      commentId: string;
      selectedText: string;
      strategy: 'inline' | 'container';
    } | null,
  ) => void;
  setIsTyping: (isTyping: boolean) => void;
  editorRef: React.RefObject<MDXEditorMethods | null>;
  onMarkdownChange: (markdown: string) => void;
  setParsedComments: (comments: CommentWithAnchor[]) => void;
  setFocusedCommentId: (id: string | null) => void;
  selectedFont: FontFamily;
  setSelectedFont: (font: FontFamily) => void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const CodeMirrorEditorWithSave: React.FC<any> = props => {
  return <CodeMirrorEditor {...props} />;
};

const fontFamilyMap = {
  Default:
    'var(--vscode-editor-font-family, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif)',
  Arial: 'Arial, sans-serif',
  'Times New Roman': '"Times New Roman", Times, serif',
  Roboto: 'Roboto, Arial, sans-serif',
  Georgia: 'Georgia, serif',
  Calibri: 'Calibri, Arial, sans-serif',
  Garamond: 'Garamond, serif',
  'Book Antiqua': '"Book Antiqua", serif',
  'Courier New': '"Courier New", "Monaco", "Menlo", monospace',
  'Open Sans': '"Open Sans", Arial, sans-serif',
  Lato: '"Lato", Arial, sans-serif',
  Montserrat: '"Montserrat", Arial, sans-serif',
  'Source Sans Pro': '"Source Sans Pro", Arial, sans-serif',
};

export const usePlugins = ({
  defaultFont,
  bookView,
  bookViewMarginHorizontal,
  bookViewPageWidth,
  bookViewPageHeight,
  bookViewShowPageBoundaries,
  bookViewPageNumberPosition = 'right',
  bookViewMarginVertical,
  currentViewMode,
  focusedCommentId,
  fontSize,
  handleViewModeChange,
  isDarkTheme,
  pendingComment,
  textAlign,
  setPendingComment,
  setIsTyping,
  editorRef,
  onMarkdownChange,
  setParsedComments,
  setFocusedCommentId,
  selectedFont,
  setSelectedFont,
}: UsePluginsProps) => {
  const currentFontSizeRef = useRef(fontSize);

  // Local state for book view inputs to prevent cursor jumping (numbers only, default to 'in' units)
  const [localBookViewPageWidth, setLocalBookViewPageWidth] = useState<string>((bookViewPageWidth || '5.5in').replace('in', ''));
  const [localBookViewMarginHorizontal, setLocalBookViewMarginHorizontal] = useState<string>((bookViewMarginHorizontal || '0.5in').replace('in', ''));
  const [localBookViewMarginVertical, setLocalBookViewMarginVertical] = useState<string>((bookViewMarginVertical || '0.5in').replace('in', ''));
  const [localBookViewPageHeight, setLocalBookViewPageHeight] = useState<string>((bookViewPageHeight || '9.8in').replace('in', ''));

  useEffect(() => {
    const editorContent = document.querySelector('.mdx-content[contenteditable="true"]') as HTMLElement;
    if (!editorContent) {
      return;
    }

    // Apply font size (affects base font size, headings will scale proportionally)
    editorContent.style.fontSize = `${fontSize}px`;

    // Ensure paragraphs inherit the font size properly
    const paragraphs = editorContent.querySelectorAll('p');
    paragraphs.forEach(p => {
      (p as HTMLElement).style.fontSize = 'inherit';
    });

    // Apply text alignment
    editorContent.style.textAlign = textAlign;

    // Apply Book View styles
    if (bookView) {
      editorContent.style.maxWidth = bookViewPageWidth || '5.5in';
      editorContent.style.paddingLeft = bookViewMarginHorizontal || '0.5in';
      editorContent.style.paddingRight = bookViewMarginHorizontal || '0.5in';
      // Vertical margin is NOT set as CSS padding — it only affects the overlay page break calculation
      editorContent.style.margin = '0 auto';
    } else {
      editorContent.style.maxWidth = '';
      editorContent.style.paddingLeft = '';
      editorContent.style.paddingRight = '';
      // paddingTop/paddingBottom already cleared
      editorContent.style.margin = '';
    }
  }, [fontSize, textAlign, bookView, bookViewPageWidth, bookViewMarginHorizontal, bookViewMarginVertical]);

  // Page boundary overlay lifecycle — includes margins for effective page height calculation
  useEffect(() => {
    if (bookView && bookViewShowPageBoundaries) {
      createPageOverlay(bookViewPageHeight, bookViewPageNumberPosition, bookViewMarginVertical);
    } else {
      destroyPageOverlay();
    }

    return () => {
      destroyPageOverlay();
    };
  }, [bookView, bookViewShowPageBoundaries, bookViewPageHeight, bookViewMarginVertical]);

  // Update page number position without recreating the overlay
  useEffect(() => {
    if (bookView && bookViewShowPageBoundaries && overlayExists()) {
      setPosition(bookViewPageNumberPosition);
    }
  }, [bookViewPageNumberPosition]);

  // Update margins on the overlay without destroying/recreating
  useEffect(() => {
    if (bookView && bookViewShowPageBoundaries && overlayExists()) {
      setMargins(bookViewMarginVertical || '0.5in');
    }
  }, [bookViewMarginVertical]);

  // Handle font changes and save to VS Code settings
  const handleFontChange = useCallback(
    (fontName: FontFamily) => {
      setSelectedFont(fontName);
      postFontSetting(fontName);
    },
    [setSelectedFont],
  );

  // Handle font size changes
  const handleFontSizeChange = useCallback((delta: number) => {
    const newSize = Math.max(8, Math.min(48, currentFontSizeRef.current + delta));
    currentFontSizeRef.current = newSize;
    // Save to VS Code settings
    postFontSizeSetting(newSize);
  }, []);

  // Handle text alignment changes
  const handleTextAlignChange = useCallback((align: string) => {
    // Save to VS Code settings
    postTextAlignSetting(align);
  }, []);

  // Handle Book View toggle
  const handleBookViewToggle = useCallback(() => {
    const newBookView = !bookView;
    // Save to VS Code settings
    postBookViewSetting(newBookView);
  }, [bookView]);

  // Handle Page Boundaries toggle
  const handlePageBoundariesToggle = useCallback(() => {
    postBookViewShowPageBoundariesSetting(!bookViewShowPageBoundaries);
  }, [bookViewShowPageBoundaries]);

  // Handle Page Number Position change
  const handleBookViewPageNumberPositionChange = useCallback((pos: 'left' | 'center' | 'right') => {
    postBookViewPageNumberPositionSetting(pos);
    // Update overlay immediately for instant visual feedback
    setPosition(pos);
  }, []);

  // Handle Page Size Preset selection
  const handlePageSizePreset = useCallback((preset: string) => {
    let width = '', margin = '', pageHeight = '', marginVertical = '';
    switch (preset) {
      case 'a5':
        width = '5.5in'; margin = '0.5in'; pageHeight = '9.8in'; marginVertical = '0.5in';
        break;
      case 'a4':
        width = '8.3in'; margin = '1in'; pageHeight = '11.7in'; marginVertical = '1in';
        break;
      case 'letter':
        width = '8.5in'; margin = '1in'; pageHeight = '11in'; marginVertical = '1in';
        break;
    }
    // Update local state immediately for instant visual feedback
    setLocalBookViewPageWidth(width.replace('in', ''));
    setLocalBookViewMarginHorizontal(margin.replace('in', ''));
    setLocalBookViewMarginVertical(marginVertical.replace('in', ''));
    // Apply CSS changes immediately (bypass round-trip)
    const editorContent = document.querySelector('.mdx-content[contenteditable="true"]') as HTMLElement | null;
    if (editorContent) {
      editorContent.style.maxWidth = width;
      editorContent.style.paddingLeft = margin;
      editorContent.style.paddingRight = margin;
      editorContent.style.paddingTop = '';
      editorContent.style.paddingBottom = '';
    }
    setPageHeight(pageHeight);
    setMargins(marginVertical);
    // Then persist to VS Code settings atomically (single message)
    postBookViewPresetSetting(width, margin, pageHeight, marginVertical);
  }, []);



  // Debounced handlers for book view inputs to prevent cursor jumping
  const handleBookViewPageWidthChange = useCallback(
    (value: string) => {
      console.log('handleBookViewPageWidthChange called with:', value);
      console.log('Current localBookViewPageWidth:', localBookViewPageWidth);

      // Update local state immediately for responsive UI
      setLocalBookViewPageWidth(value);
      postBookViewPageWidthSetting(`${value}in`);
    },
    [localBookViewPageWidth],
  );

  const handleBookViewMarginHorizontalChange = useCallback(
    (value: string) => {
      console.log('handleBookViewMarginHorizontalChange called with:', value);
      console.log('Current localBookViewMarginHorizontal:', localBookViewMarginHorizontal);

      // Update local state immediately for responsive UI
      setLocalBookViewMarginHorizontal(value);
      postBookViewMarginHorizontalSetting(`${value}in`);
    },
    [localBookViewMarginHorizontal],
  );

  const handleBookViewMarginVerticalChange = useCallback(
    (value: string) => {
      setLocalBookViewMarginVertical(value);
      const marginString = `${value}in`;
      // Update overlay immediately — vertical margin only affects page break calculation, not CSS
      setMargins(marginString);
      // Persist to extension (round-trip, handles config saving)
      postBookViewMarginVerticalSetting(marginString);
    },
    [],
  );

  const handleBookViewPageHeightChange = useCallback(
    (value: string) => {
      setLocalBookViewPageHeight(value);
      postBookViewPageHeightSetting(`${value}in`);
    },
    [],
  );

  // Update selected font when defaultFont prop changes
  useEffect(() => {
    setSelectedFont(defaultFont);
  }, [defaultFont, setSelectedFont]);

  // Sync local book view state with props when they change externally
  useEffect(() => {
    setLocalBookViewPageWidth((bookViewPageWidth || '5.5in').replace('in', ''));
  }, [bookViewPageWidth]);

  useEffect(() => {
    setLocalBookViewMarginHorizontal((bookViewMarginHorizontal || '0.5in').replace('in', ''));
  }, [bookViewMarginHorizontal]);

  useEffect(() => {
    setLocalBookViewMarginVertical((bookViewMarginVertical || '0.5in').replace('in', ''));
  }, [bookViewMarginVertical]);

  useEffect(() => {
    setLocalBookViewPageHeight((bookViewPageHeight || '9.8in').replace('in', ''));
  }, [bookViewPageHeight]);

  useEffect(() => {
    const handle = (data: DataTransfer | null, e: Event, source: 'paste' | 'drop') => {
      pendingPasteSourceUris.length = 0;
      if (!data) return;

      const hasImageBinary =
        Array.from(data.items).some(item => item.kind === 'file' && item.type.startsWith('image/')) ||
        Array.from(data.files).some(f => f.type.startsWith('image/'));
      const imageUris = collectImageFileUrisFromClipboard(data);

      logger.info(`${source} event`, {
        types: Array.from(data.types),
        hasImageBinary,
        plainText: data.getData('text/plain'),
        uriList: data.getData('text/uri-list'),
        imageUris,
      });

      if (imageUris.length === 0) return;

      if (hasImageBinary) {
        pendingPasteSourceUris.push(...imageUris);
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      void (async () => {
        for (const uri of imageUris) {
          const resolved = await requestImageUri(undefined, undefined, uri);
          logger.info(`${source} resolution`, { uri, resolved });
          if (resolved) {
            editorRef.current?.insertMarkdown(`![](${encodeImagePathForMarkdown(resolved)})\n`);
          }
        }
      })();
    };

    const onPaste = (e: ClipboardEvent) => handle(e.clipboardData, e, 'paste');
    const onDrop = (e: DragEvent) => handle(e.dataTransfer, e, 'drop');
    const onDragOver = (e: DragEvent) => {
      if (!e.dataTransfer) return;
      const types = Array.from(e.dataTransfer.types);
      if (types.includes('text/uri-list') || types.includes('Files')) {
        e.preventDefault();
      }
    };

    document.addEventListener('paste', onPaste, true);
    document.addEventListener('drop', onDrop, true);
    document.addEventListener('dragover', onDragOver, true);
    return () => {
      document.removeEventListener('paste', onPaste, true);
      document.removeEventListener('drop', onDrop, true);
      document.removeEventListener('dragover', onDragOver, true);
    };
  }, [editorRef]);

  const availableFonts = Object.keys(fontFamilyMap);

  // Callback for when comment insertion is complete
  const handleCommentInserted = useCallback(() => {
    setPendingComment(null);

    // Force immediate comment parsing by temporarily clearing isTyping
    setIsTyping(false);

    // Wait for MDX Editor to update its internal state, then get the markdown
    setTimeout(() => {
      if (editorRef?.current) {
        const updatedMarkdown = editorRef.current.getMarkdown();
        onMarkdownChange(updatedMarkdown);

        // Force comment parsing immediately to show new comment in sidebar
        try {
          const comments = DirectiveService.parseCommentDirectives(updatedMarkdown);
          const commentsWithAnchor: CommentWithAnchor[] = comments.map(comment => ({
            ...comment,
            anchoredText: comment.anchoredText ?? 'Selected text',
            startPosition: 0,
            endPosition: 0,
          }));
          setParsedComments(commentsWithAnchor);
        } catch (error) {
          logger.error('Error in forced comment parsing:', error);
        }

        // Notify extension about changes
        postDirtyState(true);
      } else {
        logger.error('No editor ref available in handleCommentInserted');
      }
    }, 200);
  }, [editorRef, onMarkdownChange, setIsTyping, setParsedComments, setPendingComment]);

  const diffSourcePluginFactory = useCallback(
    () =>
      diffSourcePlugin({
        diffMarkdown: '',
        codeMirrorExtensions: [],
      }),
    [],
  );

  const imagePluginFactory = useCallback(
    () =>
      imagePlugin({
        imageUploadHandler: async (image: File) => {
          let sourceUri: string | undefined;
          const matchIndex = pendingPasteSourceUris.findIndex(uri => uriBasename(uri) === image.name);
          if (matchIndex !== -1) {
            sourceUri = pendingPasteSourceUris[matchIndex];
            pendingPasteSourceUris.splice(matchIndex, 1);
          }

          const data = await new Promise<string | ArrayBuffer | undefined>(resolve => {
            const reader = new FileReader();
            reader.onload = e => resolve(e.target?.result ?? undefined);
            reader.onerror = () => resolve(undefined);
            reader.readAsDataURL(image);
          });
          if (!data) return '';

          return requestImageUri(data, image.name, sourceUri);
        },
        imageAutocompleteSuggestions: ['media/', './media/', '../media/'],
      }),
    [],
  );

  const commentInsertionPluginFactory = useCallback(
    () =>
      commentInsertionPlugin({
        pendingComment,
        onInsertComment: _commentData => {
          handleCommentInserted();
        },
      }),
    [handleCommentInserted, pendingComment],
  );

  /* const directivesPluginFactory = useCallback(
    () =>
      directivesPlugin({
        directiveDescriptors: [
          AdmonitionDirectiveDescriptor,
          //createCommentDirectiveDescriptor(focusedCommentId, setFocusedCommentId),
          //genericDirectiveDescriptor,
        ],
        // Disable escaping of unknown text directives
        escapeUnknownTextDirectives: false,
      }),
    [],
  ); */

  const toolbarPluginFactory = useCallback(
    () =>
      toolbarPlugin({
        toolbarContents: () => (
          <Toolbar
            selectedFont={selectedFont}
            handleFontChange={handleFontChange}
            availableFonts={availableFonts}
            bookView={bookView}
            bookViewPageWidth={bookViewPageWidth}
            bookViewMarginHorizontal={bookViewMarginHorizontal}
            currentViewMode={currentViewMode}
            onViewModeChange={handleViewModeChange}
            fontSize={fontSize}
            handleFontSizeChange={handleFontSizeChange}
            textAlign={textAlign}
            handleTextAlignChange={handleTextAlignChange}
            handleBookViewToggle={handleBookViewToggle}
            localBookViewPageWidth={localBookViewPageWidth}
            localBookViewMarginHorizontal={localBookViewMarginHorizontal}
            handleBookViewPageWidthChange={handleBookViewPageWidthChange}
            handleBookViewMarginHorizontalChange={handleBookViewMarginHorizontalChange}
            bookViewShowPageBoundaries={bookViewShowPageBoundaries}
            handlePageBoundariesToggle={handlePageBoundariesToggle}
            bookViewPageNumberPosition={bookViewPageNumberPosition}
            handleBookViewPageNumberPositionChange={handleBookViewPageNumberPositionChange}
            handlePageSizePreset={handlePageSizePreset}
            localBookViewMarginVertical={localBookViewMarginVertical}
            localBookViewPageHeight={localBookViewPageHeight}
            handleBookViewMarginVerticalChange={handleBookViewMarginVerticalChange}
            handleBookViewPageHeightChange={handleBookViewPageHeightChange}
          />
        ),
      }),
    [
      availableFonts,
      bookView,
      bookViewMarginHorizontal,
      bookViewMarginVertical,
      bookViewPageWidth,
      bookViewPageNumberPosition,
      bookViewShowPageBoundaries,
      currentViewMode,
      fontSize,
      handleBookViewMarginHorizontalChange,
      handleBookViewMarginVerticalChange,
      handleBookViewPageHeightChange,
      handleBookViewPageNumberPositionChange,
      handleBookViewToggle,
      handleBookViewPageWidthChange,
      handleFontChange,
      handleFontSizeChange,
      handlePageBoundariesToggle,
      handlePageSizePreset,
      handleTextAlignChange,
      handleViewModeChange,
      localBookViewMarginHorizontal,
      localBookViewMarginVertical,
      localBookViewPageHeight,
      localBookViewPageWidth,
      selectedFont,
      textAlign,
    ],
  );

  const codeBlockPluginFactory = useCallback(
    () =>
      codeBlockPlugin({
        defaultCodeBlockLanguage: 'js',
        codeBlockEditorDescriptors: [
          // Mermaid diagram editor - highest priority
          {
            priority: 10,
            match: (language, _code) => language === 'mermaid',
            Editor: props => <MermaidEditor {...props} isDarkTheme={isDarkTheme} />,
          },
          // Specific mappings for common aliases
          {
            priority: 5,
            match: (language, _code) => language === 'javascript',
            Editor: props => <CodeMirrorEditorWithSave {...props} language="js" />,
          },
          {
            priority: 5,
            match: (language, _code) => language === 'python',
            Editor: props => <CodeMirrorEditorWithSave {...props} language="py" />,
          },
          {
            priority: 5,
            match: (language, _code) => language === 'typescript',
            Editor: props => <CodeMirrorEditorWithSave {...props} language="ts" />,
          },
          {
            priority: 5,
            match: (language, _code) => language === 'markdown',
            Editor: props => <CodeMirrorEditorWithSave {...props} language="md" />,
          },
          {
            priority: 5,
            match: (language, _code) => language === 'yml',
            Editor: props => <CodeMirrorEditorWithSave {...props} language="yaml" />,
          },
          {
            priority: 5,
            match: (language, _code) => language === 'text',
            Editor: props => <CodeMirrorEditorWithSave {...props} language="txt" />,
          },
          {
            priority: 5,
            match: (language, _code) => language === 'shell',
            Editor: props => <CodeMirrorEditorWithSave {...props} language="sh" />,
          },
          // Top 10 additional language mappings
          {
            priority: 5,
            match: (language, _code) => language === 'rust',
            Editor: props => <CodeMirrorEditorWithSave {...props} language="rust" />,
          },
          {
            priority: 5,
            match: (language, _code) => language === 'go',
            Editor: props => <CodeMirrorEditorWithSave {...props} language="go" />,
          },
          {
            priority: 5,
            match: (language, _code) => language === 'cpp' || language === 'c++',
            Editor: props => <CodeMirrorEditorWithSave {...props} language="cpp" />,
          },
          {
            priority: 5,
            match: (language, _code) => language === 'c',
            Editor: props => <CodeMirrorEditorWithSave {...props} language="c" />,
          },
          {
            priority: 5,
            match: (language, _code) => language === 'java',
            Editor: props => <CodeMirrorEditorWithSave {...props} language="java" />,
          },
          {
            priority: 5,
            match: (language, _code) => language === 'kotlin',
            Editor: props => <CodeMirrorEditorWithSave {...props} language="kotlin" />,
          },
          {
            priority: 5,
            match: (language, _code) => language === 'swift',
            Editor: props => <CodeMirrorEditorWithSave {...props} language="swift" />,
          },
          {
            priority: 5,
            match: (language, _code) => language === 'php',
            Editor: props => <CodeMirrorEditorWithSave {...props} language="php" />,
          },
          {
            priority: 5,
            match: (language, _code) => language === 'ruby',
            Editor: props => <CodeMirrorEditorWithSave {...props} language="ruby" />,
          },
          {
            priority: 5,
            match: (language, _code) => language === 'dart',
            Editor: props => <CodeMirrorEditorWithSave {...props} language="dart" />,
          },
          // Fallback editor for any other unknown languages
          {
            priority: -10,
            match: _ => true,
            Editor: CodeMirrorEditor,
          },
        ],
      }),
    [isDarkTheme],
  );

  const codeMirrorPluginFactory = useCallback(
    () =>
      codeMirrorPlugin({
        codeBlockLanguages: {
          js: 'JavaScript',
          css: 'CSS',
          txt: 'Text',
          md: 'Markdown',
          ts: 'TypeScript',
          html: 'HTML',
          json: 'JSON',
          yaml: 'YAML',
          ini: 'INI',
          toml: 'TOML',
          xml: 'XML',
          csv: 'CSV',
          sql: 'SQL',
          py: 'Python',
          bash: 'Bash',
          sh: 'Shell',
          mermaid: 'Mermaid',
          // Top 10 additional languages
          rust: 'Rust',
          go: 'Go',
          cpp: 'C++',
          c: 'C',
          java: 'Java',
          kotlin: 'Kotlin',
          swift: 'Swift',
          php: 'PHP',
          ruby: 'Ruby',
          dart: 'Dart',
        },
        // Add better syntax theme configuration
      }),
    [],
  );

  //const frontmatterPluginFactory = () => frontmatterPlugin();

  return useMemo<RealmPlugin[]>(() => {
    return [
      headingsPlugin(),
      quotePlugin(),
      listsPlugin(),
      linkPlugin(),
      linkDialogPlugin(),
      tablePlugin(),
      thematicBreakPlugin(),
      markdownShortcutPlugin(),
      customSearchPlugin({}),
      frontmatterPlugin(),
      emojiShortcodePlugin(),
      diffSourcePluginFactory(),
      imagePluginFactory(),
      commentInsertionPluginFactory(),
      commentsPlugin({
        focusedCommentId,
        setFocusedCommentId,
        // Support admonitions and comments, with a generic fallback for unknown directives
        directiveDescriptors: [
          AdmonitionDirectiveDescriptor,
          createCommentDirectiveDescriptor(focusedCommentId, setFocusedCommentId),
          genericDirectiveDescriptor,
        ],
      }),
      //directivesPluginFactory(),
      toolbarPluginFactory(),
      codeBlockPluginFactory(),
      codeMirrorPluginFactory(),
    ];
  }, [
    codeBlockPluginFactory,
    codeMirrorPluginFactory,
    commentInsertionPluginFactory,
    diffSourcePluginFactory,
    focusedCommentId,
    imagePluginFactory,
    setFocusedCommentId,
    toolbarPluginFactory,
  ]);
};
