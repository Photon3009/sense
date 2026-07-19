import { MAX_CONTEXT_LENGTH } from '../shared/constants';
import type { ExtractedContext } from '../shared/types';

const BLOCK_ELEMENTS = ['P', 'DIV', 'ARTICLE', 'SECTION', 'LI', 'TD', 'TH', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'];

function getParentBlock(node: Node | null): HTMLElement | null {
  let current = node;

  while (current && current !== document.body) {
    if (current.nodeType === Node.ELEMENT_NODE) {
      const element = current as HTMLElement;
      if (BLOCK_ELEMENTS.includes(element.tagName)) {
        return element;
      }
    }
    current = current.parentNode;
  }

  return null;
}

function extractSurroundingSentences(text: string, selectedText: string): string {
  // Split by sentence boundaries (handles ., !, ?)
  const sentenceRegex = /[^.!?]+[.!?]+/g;
  const sentences = text.match(sentenceRegex) || [text];

  // Find sentence containing the selection
  const selectedIndex = sentences.findIndex((s) =>
    s.toLowerCase().includes(selectedText.toLowerCase().slice(0, 30))
  );

  if (selectedIndex === -1) {
    // Return first few sentences if not found
    return sentences.slice(0, 3).join(' ').trim();
  }

  // Get 1 sentence before, current, and 1 after
  const start = Math.max(0, selectedIndex - 1);
  const end = Math.min(sentences.length, selectedIndex + 2);

  return sentences.slice(start, end).join(' ').trim();
}

function findNearbyHeadings(node: Node | null): string[] {
  const headings: string[] = [];
  if (!node) return headings;

  // Find the closest section/article parent
  let parent: HTMLElement | null = node.parentElement;
  while (parent && parent !== document.body) {
    // Check for heading siblings or children
    const heading = parent.querySelector('h1, h2, h3, h4');
    if (heading && heading.textContent) {
      headings.push(heading.textContent.trim());
      if (headings.length >= 2) break;
    }

    // Also check previous siblings
    let sibling = parent.previousElementSibling;
    while (sibling && headings.length < 2) {
      if (/^H[1-4]$/.test(sibling.tagName) && sibling.textContent) {
        headings.push(sibling.textContent.trim());
      }
      sibling = sibling.previousElementSibling;
    }

    parent = parent.parentElement;
  }

  // Also get the main page heading
  const h1 = document.querySelector('h1');
  if (h1?.textContent && !headings.includes(h1.textContent.trim())) {
    headings.push(h1.textContent.trim());
  }

  return headings.slice(0, 3);
}

function getPageMetadata(): { title: string; url: string; domain: string } {
  return {
    title: document.title || '',
    url: window.location.href,
    domain: window.location.hostname.replace('www.', ''),
  };
}

export function extractContext(range: Range, selectedText: string): ExtractedContext {
  const anchorNode = range.startContainer;

  // Get parent paragraph/block element
  const parentBlock = getParentBlock(anchorNode);
  const paragraphText = parentBlock?.textContent?.trim() || '';

  // Extract surrounding sentences
  const surroundingText = extractSurroundingSentences(
    paragraphText,
    selectedText
  ).slice(0, MAX_CONTEXT_LENGTH);

  // Find nearby headings for topic context
  const nearbyHeadings = findNearbyHeadings(anchorNode);

  // Get page metadata
  const { title, url, domain } = getPageMetadata();

  return {
    selectedText,
    surroundingText,
    paragraph: paragraphText.slice(0, MAX_CONTEXT_LENGTH),
    pageTitle: title,
    pageUrl: url,
    pageDomain: domain,
    nearbyHeadings,
  };
}
