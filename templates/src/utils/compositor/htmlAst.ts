import { ulid } from 'ulid';
import type {
  CreativePanePayload,
  HtmlAstNode,
  EditableElementMetadata,
} from '@/types/compositorTypes';
import { sandboxTokenStore } from '@/stores/storykeep';

const VERBOSE = false;

const logger = {
  log: (...args: any[]) => VERBOSE && console.log('[htmlAst]', ...args),
  error: (...args: any[]) => console.error('[htmlAst]', ...args),
  group: (label: string) => VERBOSE && console.group(`[htmlAst] ${label}`),
  groupEnd: () => VERBOSE && console.groupEnd(),
};

class StyleRegistry {
  private classMap: Record<string, string>;
  private ruleMap: Record<string, string>;

  constructor(
    classMap: Record<string, string>,
    ruleMap: Record<string, string>
  ) {
    this.classMap = classMap;
    this.ruleMap = ruleMap;
  }

  lookupClass(className: string): string {
    return this.classMap[className] || className;
  }

  getRuleBody(className: string): string | undefined {
    const hashString = this.classMap[className];
    if (!hashString) return undefined;

    const hashes = hashString.split(/\s+/);

    for (const hash of hashes) {
      if (this.ruleMap[hash]) {
        return this.ruleMap[hash];
      }
    }

    return undefined;
  }
}

export async function htmlToHtmlAst(
  html: string,
  userCss: string
): Promise<CreativePanePayload> {
  logger.group(`htmlToHtmlAst Trace:`);
  logger.log('Input HTML:', html);
  let apiResult = {
    css: '',
    viewportCss: { xs: '', md: '', xl: '' },
    classMap: {} as Record<string, string>,
    ruleMap: {} as Record<string, string>,
  };

  try {
    // Only the /sandbox editor sets a sandbox token; it has no session, so the
    // compile is allowed by the token, as callAaiAPI's relay is.
    const sandboxToken = sandboxTokenStore.get();
    const res = await fetch('/api/css', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(sandboxToken && { 'X-Sandbox-Token': sandboxToken }),
      },
      body: JSON.stringify({ html, css: userCss }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data.success) {
        apiResult = {
          css: data.css,
          viewportCss: data.viewportCss,
          classMap: data.classMap,
          ruleMap: data.ruleMap,
        };
      }
    } else {
      logger.error('CSS API Error:', res.status, res.statusText);
    }
  } catch (e) {
    logger.error('Tailwind API Fetch Failed', e);
  }

  // Initialize the registry with the maps provided by the server
  const styleRegistry = new StyleRegistry(
    apiResult.classMap,
    apiResult.ruleMap
  );
  const editableRegistry: Record<string, EditableElementMetadata> = {};

  // Parse HTML
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // Walk the DOM to build the tree, applying hashes via the registry
  const tree = Array.from(doc.body.children).map((child) =>
    processNode(child as HTMLElement, styleRegistry, editableRegistry)
  );

  return {
    css: apiResult.css,
    viewportCss: apiResult.viewportCss,
    tree,
    editableElements: editableRegistry,
  };
}

export function rehydrateChildrenFromHtml(html: string): HtmlAstNode[] {
  logger.group('rehydrateChildrenFromHtml');
  const editableRegistry: Record<string, EditableElementMetadata> = {};

  const div = document.createElement('div');
  div.innerHTML = html;

  const nodes = Array.from(div.childNodes)
    .map((child) => {
      if (child.nodeType === Node.ELEMENT_NODE)
        return processRehydratedNode(child as HTMLElement, editableRegistry);
      if (child.nodeType === Node.TEXT_NODE && child.textContent)
        return { tag: 'text', text: child.textContent };
      return null;
    })
    .filter((n): n is HtmlAstNode => n !== null);

  logger.log(
    `Rehydration Complete. Assets synced: ${Object.keys(editableRegistry).length}`
  );
  logger.groupEnd();
  return nodes;
}

export function extractTextFromAst(tree: HtmlAstNode[]): string {
  const blockTags = new Set([
    'p',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'div',
    'section',
    'article',
    'li',
    'blockquote',
    'ul',
    'ol',
    'main',
    'header',
    'footer',
    'tr',
    'table',
    'form',
    'nav',
    'dt',
    'dd',
  ]);
  function traverse(nodes: HtmlAstNode[]): string {
    return nodes
      .map((node) => {
        if (node.tag === 'text') return node.text?.replace(/\s+/g, ' ') || '';
        if (node.tag === 'br') return '\n';
        const childText = node.children ? traverse(node.children) : '';
        return blockTags.has(node.tag) ? `\n${childText}\n` : childText;
      })
      .join('');
  }
  return traverse(tree)
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .replace(/\s+\n/g, '\n')
    .replace(/\n+/g, '\n')
    .trim();
}

/**
 * Serializes the AST back to a raw HTML string to feed the pipeline.
 * Preserves data-ast-id to maintain node identity during regeneration.
 */
function serializeAstToHtml(nodes: HtmlAstNode[]): string {
  const voidTags = new Set([
    'area',
    'base',
    'br',
    'col',
    'embed',
    'hr',
    'img',
    'input',
    'link',
    'meta',
    'param',
    'source',
    'track',
    'wbr',
  ]);

  return nodes
    .map((node) => {
      if (node.tag === 'text') return node.text || '';

      const attrs = Object.entries(node.attrs || {})
        .map(([key, value]) => `${key}="${value}"`)
        .join(' ');

      // Crucial: Inject the ID back so the pipeline re-claims it
      const idAttr = node.id ? `data-ast-id="${node.id}"` : '';
      const space = attrs || idAttr ? ' ' : '';
      const combinedAttrs = [idAttr, attrs].filter(Boolean).join(' ');

      const openTag = `<${node.tag}${space}${combinedAttrs}>`;

      if (voidTags.has(node.tag)) return openTag;

      const children = node.children ? serializeAstToHtml(node.children) : '';
      return `${openTag}${children}</${node.tag}>`;
    })
    .join('');
}

/**
 * Scanner: Detects Assets based on Tags or Background Image URLs.
 */
function extractMetadataFromNode(
  el: HTMLElement,
  astId: string,
  registry?: StyleRegistry
): EditableElementMetadata | null {
  logger.group(`extractMetadataFromNode Trace: ${astId}`);
  const tagName = el.tagName.toLowerCase();
  const classList = Array.from(el.classList);
  logger.log(`Target: <${tagName}> | Classes:`, classList);

  // Helper to extract common identity attributes
  const getIdentity = () => ({
    fileId: el.getAttribute('data-file-id') || undefined,
    collection: el.getAttribute('data-collection') || undefined,
    image: el.getAttribute('data-image') || undefined,
  });

  // 1. Tag-based Assets
  if (tagName === 'img') {
    const imgEl = el as HTMLImageElement;
    const meta: EditableElementMetadata = {
      astId,
      tagName,
      src: imgEl.getAttribute('src') || '',
      srcSet: imgEl.getAttribute('srcset') || undefined,
      alt: imgEl.getAttribute('alt') || '',
      ...getIdentity(),
    };
    logger.log(`[Discovery] MATCH: <img> tag`, meta);
    logger.groupEnd();
    return meta;
  }

  if (tagName === 'a') {
    const anchorEl = el as HTMLAnchorElement;
    const meta: EditableElementMetadata = {
      astId,
      tagName,
      href: anchorEl.getAttribute('href') || '',
      // Links can now carry button-like payloads (e.g. video triggers)
      buttonPayload: {
        callbackPayload: el.getAttribute('data-callback') || '',
        isExternalUrl: el.getAttribute('data-external') === 'true',
        bunnyPayload: el.getAttribute('data-bunny-payload')
          ? JSON.parse(el.getAttribute('data-bunny-payload')!)
          : undefined,
      },
    };
    logger.log(`[Discovery] MATCH: <a> tag`, meta);
    logger.groupEnd();
    return meta;
  }

  if (tagName === 'button') {
    const meta: EditableElementMetadata = {
      astId,
      tagName,
      buttonPayload: {
        callbackPayload: el.getAttribute('data-callback') || '',
        isExternalUrl: el.getAttribute('data-external') === 'true',
        bunnyPayload: el.getAttribute('data-bunny-payload')
          ? JSON.parse(el.getAttribute('data-bunny-payload')!)
          : undefined,
      },
    };
    logger.log(`[Discovery] MATCH: <button> tag`, meta);
    logger.groupEnd();
    return meta;
  }

  // 2. Background Image Detection (URL only)
  let bgImageUrl = '';

  // Check Inline Style
  const inlineBg = el.style.backgroundImage;
  if (inlineBg && inlineBg !== 'none') {
    const match = inlineBg.match(/url\(["']?(.*?)["']?\)/);
    if (match) {
      bgImageUrl = match[1];
      logger.log(`[Discovery] Found inline background-image: ${bgImageUrl}`);
    }
  }

  // Check Registry for class-based background image URLs
  if (!bgImageUrl && registry) {
    for (const cls of classList) {
      const ruleBody = registry.getRuleBody(cls);
      if (ruleBody) {
        const urlMatch = ruleBody.match(
          /background-image:\s*url\(["']?(.*?)["']?\)/
        );
        if (urlMatch) {
          bgImageUrl = urlMatch[1];
          logger.log(
            `[Discovery] SUCCESS: Found background image in class "${cls}": ${bgImageUrl}`
          );
          break;
        }
      }
    }
  }

  if (bgImageUrl) {
    const meta: EditableElementMetadata = {
      astId,
      tagName,
      src: bgImageUrl,
      isCssBackground: true,
      ...getIdentity(),
    };
    logger.groupEnd();
    return meta;
  }

  logger.log(`[Discovery] REJECTED: No managed capabilities found.`);
  logger.groupEnd();
  return null;
}

/**
 * processNode: The primary entry point for converting a live DOM element into an AST node.
 * Strictly whitelists allowed attributes and sanitizes text content to prevent
 * "sloppy" storage and ephemeral attribute leakage.
 */
function processNode(
  el: HTMLElement,
  registry: StyleRegistry,
  editableRegistry: Record<string, EditableElementMetadata>
): HtmlAstNode {
  const tagName = el.tagName.toLowerCase();

  const isTextEditable = [
    'p',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'li',
  ].includes(tagName);

  const metadataCheck = extractMetadataFromNode(el, 'temp', registry);
  const isIdentifiableAsset = !!metadataCheck;

  const existingId = el.getAttribute('data-ast-id');
  let id: string | undefined = existingId || undefined;

  if (!id && (isTextEditable || isIdentifiableAsset)) {
    id = `ast-${ulid().toLowerCase()}`;
  }

  if (id && isIdentifiableAsset) {
    const finalMetadata = extractMetadataFromNode(el, id, registry);
    if (finalMetadata) {
      editableRegistry[id] = finalMetadata;
    }
  }

  const attrs: Record<string, string> = {};
  const allowedAttributes = [
    'style',
    'src',
    'srcset',
    'alt',
    'href',
    'target',
    'type',
    'value',
    'placeholder',
    'data-file-id',
    'data-collection',
    'data-image',
    'data-callback',
    'data-external',
    'data-bunny-payload',
  ];

  if (el.hasAttributes()) {
    for (const attr of Array.from(el.attributes)) {
      if (attr.name === 'class') {
        const tokens = attr.value
          .split(/\s+/)
          .flatMap((c) => registry.lookupClass(c).split(/\s+/));
        attrs['class'] = Array.from(new Set(tokens.filter(Boolean))).join(' ');
      } else if (allowedAttributes.includes(attr.name)) {
        logger.log(
          `Keeping attribute on <${tagName}>:`,
          attr.name,
          '=',
          attr.value
        );
        attrs[attr.name] = attr.value;
      }
    }
  }

  const children: HtmlAstNode[] = Array.from(el.childNodes)
    .map((child) => {
      if (child.nodeType === Node.ELEMENT_NODE) {
        return processNode(child as HTMLElement, registry, editableRegistry);
      }
      if (child.nodeType === Node.TEXT_NODE) {
        const cleanedText = child.textContent?.replace(/\s+/g, ' ');
        if (cleanedText) {
          return {
            tag: 'text',
            text: cleanedText,
            id: isTextEditable ? `ast-${ulid().toLowerCase()}` : undefined,
          };
        }
      }
      return null;
    })
    .filter((n): n is HtmlAstNode => n !== null);

  return { tag: tagName, attrs, children, id };
}

/**
 * processRehydratedNode: Rebuilds an AST node from a static HTML snippet.
 * Shares the same strict attribute whitelist and text sanitization as processNode.
 */
function processRehydratedNode(
  el: HTMLElement,
  editableRegistry: Record<string, EditableElementMetadata>
): HtmlAstNode {
  const tagName = el.tagName.toLowerCase();
  const id = el.getAttribute('data-ast-id') || undefined;

  if (id) {
    const metadata = extractMetadataFromNode(el, id);
    if (metadata) {
      editableRegistry[id] = metadata;
    }
  } else {
    const capabilityMeta = extractMetadataFromNode(
      el,
      `rehydrated-${ulid().toLowerCase()}`
    );
    if (capabilityMeta) {
      editableRegistry[capabilityMeta.astId] = capabilityMeta;
    }
  }

  const attrs: Record<string, string> = {};
  const allowedAttributes = [
    'class',
    'style',
    'src',
    'srcset',
    'alt',
    'href',
    'target',
    'type',
    'value',
    'placeholder',
    'data-file-id',
    'data-collection',
    'data-image',
    'data-callback',
    'data-external',
    'data-bunny-payload',
  ];

  if (el.hasAttributes()) {
    for (const attr of Array.from(el.attributes)) {
      if (allowedAttributes.includes(attr.name)) {
        attrs[attr.name] = attr.value;
      }
    }
  }

  const children: HtmlAstNode[] = Array.from(el.childNodes)
    .map((child) => {
      if (child.nodeType === Node.ELEMENT_NODE)
        return processRehydratedNode(child as HTMLElement, editableRegistry);
      if (child.nodeType === Node.TEXT_NODE) {
        const cleanedText = child.textContent?.replace(/\s+/g, ' ');
        if (cleanedText) {
          return { tag: 'text', text: cleanedText };
        }
      }
      return null;
    })
    .filter((n): n is HtmlAstNode => n !== null);

  return { tag: tagName, attrs, children, id };
}

/**
 * atomic update logic for Creative Panes.
 * 1. Patches the AST (for src/href/callback).
 * 2. Patches the CSS (for background images).
 * 3. Re-runs the pipeline to generate fresh viewport CSS and registry.
 */
export async function regenerateCreativePane(
  originalPayload: CreativePanePayload,
  astId: string,
  updates: Partial<EditableElementMetadata>
): Promise<CreativePanePayload> {
  const deepClone = <T>(obj: T): T => JSON.parse(JSON.stringify(obj));
  const tree = deepClone(originalPayload.tree);
  let css = originalPayload.css;

  const findAndPatchNode = (nodes: HtmlAstNode[]): HtmlAstNode | null => {
    for (const node of nodes) {
      if (node.id === astId) return node;
      if (node.children) {
        const found = findAndPatchNode(node.children);
        if (found) return found;
      }
    }
    return null;
  };

  const targetNode = findAndPatchNode(tree);

  if (targetNode) {
    if (!targetNode.attrs) targetNode.attrs = {};

    // 1. Identity Persistence (Uploaded Files)
    if (updates.fileId) {
      targetNode.attrs['data-file-id'] = updates.fileId;
    } else if (updates.src !== undefined) {
      delete targetNode.attrs['data-file-id'];
    }

    // 2. Identity Persistence (Artpack)
    if (updates.collection) {
      targetNode.attrs['data-collection'] = updates.collection;
    } else if (updates.collection === null) {
      delete targetNode.attrs['data-collection'];
    }
    if (updates.image) {
      targetNode.attrs['data-image'] = updates.image;
    } else if (updates.image === null) {
      delete targetNode.attrs['data-image'];
    }
    if (updates.src && updates.tagName === 'img') {
      targetNode.attrs.src = updates.src;
      if (updates.srcSet) {
        targetNode.attrs.srcset = updates.srcSet;
      } else {
        delete targetNode.attrs.srcset;
      }
    }
    if (updates.alt) {
      targetNode.attrs.alt = updates.alt;
    }
    if (updates.href && updates.tagName === 'a') {
      targetNode.attrs.href = updates.href;
    }

    // 3. Button Payload Persistence (Buttons & Links)
    if (updates.buttonPayload) {
      const { callbackPayload, isExternalUrl, bunnyPayload } =
        updates.buttonPayload;

      if (callbackPayload) targetNode.attrs['data-callback'] = callbackPayload;
      if (isExternalUrl !== undefined)
        targetNode.attrs['data-external'] = String(isExternalUrl);
      if (bunnyPayload)
        targetNode.attrs['data-bunny-payload'] = JSON.stringify(bunnyPayload);
    }

    // 4. Background Image Persistence (The Fix)
    if (updates.isCssBackground && updates.src) {
      // Always use inline style for user-edited background images.
      // This is robust, handles override specificity automatically,
      // and avoids the complexity of patching hashed CSS rules.
      let currentStyle = targetNode.attrs['style'] || '';

      // Remove existing background-image property if present to avoid duplicates
      currentStyle = currentStyle
        .replace(/background-image:\s*url\([^)]+\);?/gi, '')
        .trim();

      // Append the new background image
      const newBgRule = `background-image: url('${updates.src}');`;
      targetNode.attrs['style'] = currentStyle
        ? `${currentStyle} ${newBgRule}`
        : newBgRule;
    }
  }

  const html = serializeAstToHtml(tree);
  const newPayload = await htmlToHtmlAst(html, css);

  if (originalPayload.editableElements) {
    for (const [id, originalMeta] of Object.entries(
      originalPayload.editableElements
    )) {
      if (newPayload.editableElements[id]) {
        if (originalMeta.base64Data) {
          newPayload.editableElements[id].base64Data = originalMeta.base64Data;
        }
        if (originalMeta.fileId && !newPayload.editableElements[id].fileId) {
          newPayload.editableElements[id].fileId = originalMeta.fileId;
        }
      }
    }
  }

  if (newPayload.editableElements[astId]) {
    newPayload.editableElements[astId] = {
      ...newPayload.editableElements[astId],
      ...updates,
    };
  }

  return newPayload;
}

/**
 * Uploads every pending base64 image of a creative pane and puts the uploaded file
 * in its place. A failed image does not stop the others: the result holds the pane
 * with every image that did upload, plus the elements that failed, so the caller can
 * keep the uploads and fail the save (a retry then uploads only the rest).
 */
export async function scanAndReplaceBase64(
  payload: CreativePanePayload,
  uploadFn: (
    base64: string
  ) => Promise<{ fileId: string; src: string; srcSet?: string }>
): Promise<{
  payload: CreativePanePayload;
  failed: { elementId: string; message: string }[];
}> {
  logger.group('scanAndReplaceBase64');
  let currentPayload = JSON.parse(
    JSON.stringify(payload)
  ) as CreativePanePayload;
  const elements = currentPayload.editableElements || {};
  const failed: { elementId: string; message: string }[] = [];
  let modifiedCount = 0;

  for (const [astId, meta] of Object.entries(elements)) {
    let dataToUpload = meta.base64Data;
    if (!dataToUpload && meta.src && meta.src.startsWith('data:')) {
      logger.log(
        `[Base64] Recovering metadata-less base64 from src for ${astId}`
      );
      dataToUpload = meta.src;
    }

    if (dataToUpload) {
      logger.log(`[Base64] Found pending upload for element ${astId}`);
      try {
        const result = await uploadFn(dataToUpload);
        logger.log(
          `[Base64] Upload successful for ${astId}. FileID: ${result.fileId}`
        );

        currentPayload = await regenerateCreativePane(currentPayload, astId, {
          src: result.src,
          srcSet: result.srcSet,
          fileId: result.fileId,
          base64Data: undefined,
          tagName: meta.tagName,
          isCssBackground: meta.isCssBackground,
        });
        modifiedCount++;
      } catch (err) {
        logger.error(`[Base64] Failed to upload asset for ${astId}`, err);
        failed.push({
          elementId: astId,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  logger.log(
    `Scan complete. Modified ${modifiedCount} elements, ${failed.length} failed.`
  );
  logger.groupEnd();
  return { payload: currentPayload, failed };
}

export function extractFileIdsFromAst(payload: CreativePanePayload): string[] {
  if (VERBOSE) logger.group('extractFileIdsFromAst');
  const fileIds = new Set<string>();
  const elements = payload.editableElements || {};

  Object.values(elements).forEach((meta) => {
    if (meta.fileId) {
      fileIds.add(meta.fileId);
    }
  });

  const results = Array.from(fileIds);
  if (VERBOSE) {
    logger.log(`Found ${results.length} unique file IDs:`, results);
    logger.groupEnd();
  }
  return results;
}

/**
 * Simple Markdown to HTML converter.
 * Handles:
 * - Headers (## through ######)
 * - Unordered lists (- item)
 * - Bold (**text**)
 * - Italic (*text*)
 * - Links ([text](url))
 * - Paragraphs (everything else)
 */
export function markdownToHtml(markdown: string): string {
  const lines = markdown.split('\n');
  let html = '';
  let inList = false;

  const parseInline = (text: string): string => {
    return (
      text
        // Bold: **text**
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        // Italic: *text*
        .replace(/\*(.*?)\*/g, '<em>$1</em>')
        // Link: [text](url)
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
    );
  };

  for (const line of lines) {
    const trimmed = line.trim();

    // Skip empty lines, but close list if open
    if (!trimmed) {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      continue;
    }

    // Headers (## to ######) - Note: Ignoring # (h1) as per standard rules
    const headerMatch = trimmed.match(/^(#{2,6})\s+(.*)$/);
    if (headerMatch) {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      const level = headerMatch[1].length;
      const content = parseInline(headerMatch[2]);
      html += `<h${level}>${content}</h${level}>`;
      continue;
    }

    // Unordered Lists (- item)
    const listMatch = trimmed.match(/^-\s+(.*)$/);
    if (listMatch) {
      if (!inList) {
        html += '<ul>';
        inList = true;
      }
      const content = parseInline(listMatch[1]);
      html += `<li>${content}</li>`;
      continue;
    }

    // Paragraphs (default block)
    if (inList) {
      html += '</ul>';
      inList = false;
    }
    html += `<p>${parseInline(trimmed)}</p>`;
  }

  // Close any remaining open list
  if (inList) {
    html += '</ul>';
  }

  return html;
}

/**
 * Sanitizes HTML for AI processing or other non-editor contexts.
 * Strips editor-specific guards, metadata, and heavy base64 data.
 */
export function cleanHtml(html: string): string {
  if (!html) return '';

  return (
    html
      // 1. Revert Base64 images to static placeholder to save tokens and avoid confusion
      .replace(/src="data:[^"]*"/g, 'src="/static.jpg"')
      // 2. Remove Content Editable attribute
      .replace(/contenteditable="true"/g, '')
      .replace(/contenteditable="false"/g, '')
      // 3. Remove Editor Interaction Guards
      .replace(/onclick="return false;"/g, '')
      .replace(/style="pointer-events: none;"/g, '')
      // 4. Remove Internal Upload Metadata
      .replace(/data-file-id="[^"]*"/g, '')
      // 5. Clean up resulting double spaces
      .replace(/\s{2,}/g, ' ')
  );
}
