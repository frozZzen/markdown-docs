import { hasFrontmatter$, insertFrontmatter$ } from '@/components/plugins/frontmatter';
import { FontFamily } from '@/types';
import {
  BlockTypeSelect,
  BoldItalicUnderlineToggles,
  ConditionalContents,
  CreateLink,
  InsertAdmonition,
  InsertCodeBlock,
  InsertTable,
  InsertThematicBreak,
  ListsToggle,
  Select,
  Separator,
  TooltipWrap,
} from '@mdxeditor/editor';
import { useCellValue, usePublisher } from '@mdxeditor/gurx';
import {
  AArrowDown,
  AArrowUp,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  BookOpen,
  FileText,
  Layout,
  Undo,
} from 'lucide-react';
import { memo } from 'react';

interface ToolbarGroupsProps {
  selectedFont: string;
  handleFontChange: (font: FontFamily) => void;
  availableFonts: string[];
  isOverflow?: boolean;
  hiddenGroups?: string[];
  currentViewMode?: 'rich-text' | 'source' | 'diff';
  fontSize?: number;
  handleFontSizeChange?: (delta: number) => void;
  textAlign?: string;
  handleTextAlignChange?: (align: string) => void;
  bookView?: boolean;
  localBookViewPageWidth?: string;
  localBookViewMarginHorizontal?: string;
  handleBookViewToggle: () => void;
  handleBookViewPageWidthChange: (width: string) => void;
  handleBookViewMarginHorizontalChange: (margin: string) => void;
  bookViewShowPageBoundaries?: boolean;
  handlePageBoundariesToggle?: () => void;
  bookViewPageNumberPosition?: 'left' | 'center' | 'right';
  handleBookViewPageNumberPositionChange?: (pos: 'left' | 'center' | 'right') => void;
  handlePageSizePreset?: (preset: string) => void;
  localBookViewMarginVertical?: string;
  localBookViewPageHeight?: string;
  handleBookViewMarginVerticalChange?: (value: string) => void;
  handleBookViewPageHeightChange?: (value: string) => void;
}

export const ToolbarGroups = memo(
  ({
    selectedFont,
    handleFontChange,
    availableFonts,
    isOverflow = false,
    hiddenGroups = [],
    currentViewMode,
    fontSize,
    handleFontSizeChange,
    textAlign,
    handleTextAlignChange,
    bookView,
    handleBookViewToggle,
    localBookViewPageWidth,
    localBookViewMarginHorizontal,
    handleBookViewPageWidthChange,
    handleBookViewMarginHorizontalChange,
    bookViewShowPageBoundaries,
    handlePageBoundariesToggle,
    bookViewPageNumberPosition,
    handleBookViewPageNumberPositionChange,
    handlePageSizePreset,
    localBookViewMarginVertical,
    localBookViewPageHeight,
    handleBookViewMarginVerticalChange,
    handleBookViewPageHeightChange,
  }: ToolbarGroupsProps) => {
    const groupClass = isOverflow ? 'overflow-group' : 'toolbar-group';

    const shouldShowGroup = (groupName: string) => {
      return currentViewMode !== 'source' && isOverflow
        ? hiddenGroups.includes(groupName)
        : !hiddenGroups.includes(groupName);
    };

    return (
      <>
        {/* Block Type (text style) - before font selection */}
        {shouldShowGroup('display-font') && (
          <>
            <div
              className={`${groupClass} ${isOverflow ? 'overflow-group verflow-display-font' : 'display-font-group'}`}
            >
              <BlockTypeSelect />
              {!isOverflow && <Separator />}
            </div>
          </>
        )}

        {/* Font Selection - now properly positioned */}
        {shouldShowGroup('font-style') && (
          <>
            <div className={`${groupClass} ${isOverflow ? 'overflow-group overflow-font-style' : 'font-style-group'}`}>
              <Select
                value={selectedFont}
                onChange={val => handleFontChange(val as FontFamily)}
                triggerTitle="Select Font"
                placeholder="Font"
                items={availableFonts.map((font: string) => ({
                  value: font,
                  label: font,
                  className: `font-option-${font.toLowerCase().replace(/\s+/g, '-')}`,
                }))}
              />
              {!isOverflow && <Separator />}
            </div>
          </>
        )}

        {/* Font Size Controls */}
        {shouldShowGroup('font-size') && handleFontSizeChange && (
          <>
            <div className={`${groupClass} ${isOverflow ? 'overflow-group overflow-font-size' : 'font-size-group'}`}>
              <button
                className="custom-button _toolbarToggleItem_1e2ox_208"
                title="Decrease Font Size"
                onClick={() => handleFontSizeChange(-1)}
              >
                <AArrowDown size={16} />
              </button>
              <button
                className="custom-button _toolbarToggleItem_1e2ox_208"
                title="Increase Font Size"
                onClick={() => handleFontSizeChange(1)}
              >
                <AArrowUp size={16} />
              </button>
              <button
                className="custom-button _toolbarToggleItem_1e2ox_208"
                title="Reset Font Size"
                onClick={() => handleFontSizeChange?.(14 - (fontSize ?? 14))}
              >
                <Undo size={16} />
              </button>
              {!isOverflow && <Separator />}
            </div>
          </>
        )}

        {shouldShowGroup('formatting') && (
          <>
            <div className={`${groupClass} ${isOverflow ? 'overflow-group overflow-formatting' : 'formatting-group'}`}>
              <BoldItalicUnderlineToggles />
              {!isOverflow && <Separator />}
            </div>
          </>
        )}

        {shouldShowGroup('admonition') && (
          <>
            <div
              className={`${groupClass} ${isOverflow ? 'overflow-admonition overflow-admonition' : 'admonition-group'}`}
            >
              <InsertAdmonition />
              {!isOverflow && <Separator />}
            </div>
          </>
        )}

        {shouldShowGroup('blocks') && (
          <>
            <div className={`${groupClass} ${isOverflow ? 'overflow-group overflow-blocks' : 'blocks-group'}`}>
              <ConditionalContents
                options={[
                  {
                    when: editor => editor?.editorType === 'codeblock',
                    contents: () => null,
                  },
                  {
                    fallback: () => <InsertCodeBlock />,
                  },
                ]}
              />
              <CreateLink />
              <InsertFrontmatterButton />
              <InsertTable />
              <InsertThematicBreak />
              {!isOverflow && <Separator />}
            </div>
          </>
        )}

        {/* Text Justification Controls */}
        {shouldShowGroup('text-align') && handleTextAlignChange && (
          <>
            <div className={`${groupClass} ${isOverflow ? 'overflow-group overflow-text-align' : 'text-align-group'}`}>
              <button
                className={`custom-button _toolbarToggleItem_1e2ox_208 ${textAlign === 'left' ? 'active' : ''}`}
                title="Align Left"
                onClick={() => handleTextAlignChange('left')}
              >
                <AlignLeft size={16} />
              </button>
              <button
                className={`custom-button _toolbarToggleItem_1e2ox_208 ${textAlign === 'center' ? 'active' : ''}`}
                title="Align Center"
                onClick={() => handleTextAlignChange('center')}
              >
                <AlignCenter size={16} />
              </button>
              <button
                className={`custom-button _toolbarToggleItem_1e2ox_208 ${textAlign === 'right' ? 'active' : ''}`}
                title="Align Right"
                onClick={() => handleTextAlignChange('right')}
              >
                <AlignRight size={16} />
              </button>
              <button
                className={`custom-button _toolbarToggleItem_1e2ox_208 ${textAlign === 'justify' ? 'active' : ''}`}
                title="Justify"
                onClick={() => handleTextAlignChange('justify')}
              >
                <AlignJustify size={16} />
              </button>
              {!isOverflow && <Separator />}
            </div>
          </>
        )}

        {shouldShowGroup('lists') && (
          <>
            <div className={`${groupClass} ${isOverflow ? 'overflow-group overflow-lists' : 'lists-group'}`}>
              <ListsToggle />
              {!isOverflow && <Separator />}
            </div>
          </>
        )}

        {/* Book View Toggle */}
        {shouldShowGroup('book-view') && handleBookViewToggle && (
          <>
            <div className={`${groupClass} ${isOverflow ? 'overflow-group overflow-book-view' : 'book-view-group'}`}>
              <button
                className={`custom-button _toolbarToggleItem_1e2ox_208 ${bookView ? 'active' : ''}`}
                title="Toggle book view mode"
                onClick={handleBookViewToggle}
              >
                <BookOpen size={16} />
              </button>
              <input
                type="number"
                placeholder="5.5"
                title="Book view content width in inches (e.g., 5.5)"
                value={localBookViewPageWidth}
                onChange={e => handleBookViewPageWidthChange(e.target.value)}
                step="0.1"
                min="1"
                style={{
                  width: '50px',
                  padding: '3px 2px',
                  margin: '0 2px',
                  fontSize: '17px',
                  border: '1px solid var(--vscode-input-border)',
                  background: 'var(--vscode-input-background)',
                  color: 'var(--vscode-input-foreground)',
                  borderRadius: '2px',
                }}
              />
              <input
                type="number"
                placeholder="0.5"
                title="Book view horizontal margins in inches (e.g., 0.5)"
                value={localBookViewMarginHorizontal}
                onChange={e => handleBookViewMarginHorizontalChange(e.target.value)}
                step="0.1"
                min="0"
                style={{
                  width: '50px',
                  padding: '3px 2px',
                  margin: '0 2px',
                  fontSize: '17px',
                  border: '1px solid var(--vscode-input-border)',
                  background: 'var(--vscode-input-background)',
                  color: 'var(--vscode-input-foreground)',
                  borderRadius: '2px',
                }}
              />
              <input
                type="number"
                placeholder="9.8"
                title="Book view page height in inches (e.g., 9.8)"
                value={localBookViewPageHeight || '9.8'}
                onChange={e => handleBookViewPageHeightChange?.(e.target.value)}
                step="0.1"
                min="1"
                style={{
                  width: '50px',
                  padding: '3px 2px',
                  margin: '0 2px',
                  fontSize: '17px',
                  border: '1px solid var(--vscode-input-border)',
                  background: 'var(--vscode-input-background)',
                  color: 'var(--vscode-input-foreground)',
                  borderRadius: '2px',
                }}
              />
              <input
                type="number"
                placeholder="0.5"
                title="Book view vertical margin in inches (top+bottom, e.g., 0.5)"
                value={localBookViewMarginVertical || '0.5'}
                onChange={e => handleBookViewMarginVerticalChange?.(e.target.value)}
                step="0.1"
                min="0"
                style={{
                  width: '50px',
                  padding: '3px 2px',
                  margin: '0 2px',
                  fontSize: '17px',
                  border: '1px solid var(--vscode-input-border)',
                  background: 'var(--vscode-input-background)',
                  color: 'var(--vscode-input-foreground)',
                  borderRadius: '2px',
                }}
              />

              {/* Page Size Preset Selector */}
              {handlePageSizePreset && (
                <select
                  title="Page size preset"
                  className="toolbar-select page-size-select"
                  defaultValue=""
                  onChange={e => {
                    if (e.target.value) {
                      handlePageSizePreset(e.target.value);
                      e.target.value = '';
                    }
                  }}
                  style={{
                    width: '52px',
                    padding: '3px 2px',
                    margin: '0 2px',
                    fontSize: '13px',
                    border: '1px solid var(--vscode-input-border)',
                      background: 'var(--vscode-input-background)',
                      color: 'var(--vscode-input-foreground)',
                      borderRadius: '2px',
                    }}
                  >
                    <option value="">Size</option>
                    <option value="a5">A5</option>
                    <option value="a4">A4</option>
                    <option value="letter">Letter</option>
                  </select>
                )}
              {!isOverflow && <Separator />}
            </div>
          </>
        )}

        {/* ✦ Page Boundaries Section — only visible when book view is on */}
        {bookView && (isOverflow ? hiddenGroups.includes('page-boundaries') : true) && (
          <>
            {/* Page Boundaries Toggle */}
            {shouldShowGroup('page-boundaries') && handlePageBoundariesToggle && (
              <div
                className={`${groupClass} ${isOverflow ? 'overflow-group overflow-page-boundaries' : 'page-boundaries-group'}`}
              >
                <button
                  className={`custom-button _toolbarToggleItem_1e2ox_208 ${bookViewShowPageBoundaries ? 'active' : ''}`}
                  title="Show page boundaries and page numbers"
                  onClick={handlePageBoundariesToggle}
                >
                  <Layout size={16} />
                </button>

                {/* Page Number Position Selector */}
                {bookViewShowPageBoundaries && handleBookViewPageNumberPositionChange && (
                  <select
                    title="Page number position"
                    className="toolbar-select page-num-pos-select"
                    defaultValue={bookViewPageNumberPosition || 'right'}
                    onChange={e => handleBookViewPageNumberPositionChange(e.target.value as 'left' | 'center' | 'right')}
                    style={{
                      width: '58px',
                      padding: '3px 2px',
                      margin: '0 2px',
                      fontSize: '13px',
                      border: '1px solid var(--vscode-input-border)',
                      background: 'var(--vscode-input-background)',
                      color: 'var(--vscode-input-foreground)',
                      borderRadius: '2px',
                    }}
                  >
                    <option value="right">→#</option>
                    <option value="center">—#—</option>
                    <option value="left">#←</option>
                  </select>
                )}
                {!isOverflow && <Separator />}
              </div>
            )}
          </>
        )}
      </>
    );
  },
);

const InsertFrontmatterButton = () => {
  const insertFrontmatter = usePublisher(insertFrontmatter$);
  const hasFrontmatter = useCellValue(hasFrontmatter$);

  return (
    <TooltipWrap title={hasFrontmatter ? 'Frontmatter already exists' : 'Insert frontmatter'}>
      <button
        className="custom-button _toolbarToggleItem_1e2ox_208"
        disabled={hasFrontmatter}
        onClick={() => insertFrontmatter()}
      >
        <FileText size={16} />
      </button>
    </TooltipWrap>
  );
};
