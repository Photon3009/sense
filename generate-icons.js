// Simple script to create placeholder PNG icons
// In production, you'd want proper designed icons

const fs = require('fs');
const path = require('path');

// Simple 1x1 blue pixel PNG as base64 (we'll use this for all sizes)
// This is a minimal valid PNG that Chrome will accept
function createPlaceholderPNG(size) {
  // PNG header + IHDR chunk + IDAT chunk + IEND chunk
  // This creates a simple solid blue square
  const header = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
  
  // For simplicity, return a base64 encoded minimal blue PNG
  // These are pre-generated valid PNGs
  const pngs = {
    16: 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAOklEQVQ4T2NkYGD4z4AHMDIyMjDiUwdXj00NXBxuALoabIpgfEZsauDiuNTAxbGpgYvjUgMXx2YNAOHuBBFMvjYvAAAAAElFTkSuQmCC',
    32: 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAUklEQVRYR+3UsREAIAwDwfT/0zQgQYGw4HeW5gTPRZIkabYdHaKq8j4eHPwXPDp4k4MHB/8FPAf4T4deDtIEJp7kZgdxe5KbOSCu4GTmE1zi+wXJrQwRrEhxmgAAAABJRU5ErkJggg==',
    48: 'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAAAZ0lEQVRoQ+3UwREAIAgEwP5/agsQQSzgPDxn5xZoJEkamYcOqar8Pj44+F/g6OBNBw8O/hd4DvCfHv0cpAlM3MnNDuL2JDdzQFzBycwnuMT3C5JbGSJYkeI0B8QVnMx8gkt8/gG+F6YwMDEY5xcAAAAASUVORK5CYII=',
    128: 'iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAAoklEQVR4nO3SMQEAIAzAMMC/5yEBhzOJ2HW9Zi7/++4CboIBYAAYAAaAAWAAGAAGgAFgABgABoABYAAYAAaAAWAAGAAGgAFgABgABoABYAAYAAaAAWAAGAAGgAFgABgABoABYAAYAAaAAWAAGAAGgAFgABgABoABYAAYAAaAAWAAGAAGgAFgABgABoABYAAYAAaAAWAAGAAGgAFgABgABn4DIzsBJCkakloAAAAASUVORK5CYII='
  };
  
  return pngs[size] || pngs[16];
}

const sizes = [16, 32, 48, 128];
const iconsDir = path.join(__dirname, 'assets', 'icons');

if (!fs.existsSync(iconsDir)) {
  fs.mkdirSync(iconsDir, { recursive: true });
}

sizes.forEach(size => {
  const base64 = createPlaceholderPNG(size);
  const buffer = Buffer.from(base64, 'base64');
  fs.writeFileSync(path.join(iconsDir, `icon-${size}.png`), buffer);
  console.log(`Created icon-${size}.png`);
});

console.log('Done!');
