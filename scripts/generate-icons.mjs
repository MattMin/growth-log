// Run from the repository root with node scripts/generate-icons.mjs.
// The same bear is rendered at three optical sizes. Only the launcher gets a full-bleed background.
import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';

function artwork(variant) {
  const small = variant === 'tab';
  const scale = { tab: 1.09, touch: 1, maskable: 0.79 }[variant];
  const rays = Array.from({ length: 12 }, (_, i) =>
    `<path transform="rotate(${i * 30} 128 133)" d="M128 133L100 -90H154Z"/>`).join('\n    ');
  const ears = [49, 207].map(x => `
    <circle cx="${x}" cy="82" r="30" fill="#ffb025"/>
    <circle cx="${x}" cy="82" r="15" fill="#ed6337" stroke-width="7"/>`).join('');
  const eyes = [85, 171].map(x => `
    <ellipse cx="${x}" cy="139" rx="${small ? 13 : 10}" ry="16"/>
    ${small ? '' : `<circle cx="${x-3}" cy="133" r="3.6" fill="white"/>`}`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="sky" x2="0" y2="1">
      <stop stop-color="#45ccff"/><stop offset=".55" stop-color="#1977f7"/><stop offset="1" stop-color="#153aa4"/>
    </linearGradient>
    <linearGradient id="fur" x2=".16" y2="1">
      <stop stop-color="#ffe453"/><stop offset=".65" stop-color="#ffb621"/><stop offset="1" stop-color="#ff9029"/>
    </linearGradient>
  </defs>
  ${small ? '' : `<rect width="256" height="256" fill="url(#sky)"/>
  <g fill="#a9edff" opacity=".18">
    ${rays}
  </g>`}
  <g transform="translate(128 128) scale(${scale}) translate(-128 -128)"
     stroke="#12224b" stroke-width="${small ? 13 : 10}" stroke-linecap="round" stroke-linejoin="round">
    ${ears}
    <path fill="#12224b" d="M34 146C34 85 77 57 128 57S222 85 222 146C244 209 190 235 128 235S12 209 34 146Z"/>
    <path fill="url(#fur)" d="M34 140C34 79 77 51 128 51S222 79 222 140C244 203 190 227 128 227S12 203 34 140Z"/>
    ${small ? '' : `<path fill="#ee7430" stroke="none" d="M35 164Q47 209 128 209T221 164C222 203 184 222 128 222S34 203 35 164Z"/>
    <path d="M63 102Q76 80 102 74" fill="none" stroke="#fff596" stroke-width="8"/>`}
    <path d="M127 64Q112 29 77 36Q80 73 127 64Z" fill="#85ec56"/>
    <path d="M126 64Q127 20 178 18Q179 62 126 64Z" fill="#42d993"/>
    ${small ? '' : '<path d="M140 44Q149 32 165 30" stroke="#baff99" stroke-width="6" fill="none"/>'}
    <g stroke="none" fill="#12224b">
      <ellipse cx="128" cy="173" rx="44" ry="34" fill="#fff3cc"/>
      ${eyes}
      <path d="M114 158C114 151 142 151 142 158C142 167 133 173 128 173S114 167 114 158Z"/>
      ${small ? '' : `<ellipse cx="63" cy="163" rx="14" ry="8" fill="#ff7151"/>
      <ellipse cx="193" cy="163" rx="14" ry="8" fill="#ff7151"/>`}
    </g>
    <path d="M110 180Q128 201 146 180" stroke-width="${small ? 10 : 8}" fill="none"/>
  </g>
</svg>\n`.replace(/^[ \t]*\n/gm, '');
}

function png(source, size) {
  return sharp(Buffer.from(source), { density: 576 }).resize(size).png().toBuffer();
}

// The ICO directory points to one PNG for each browser scale.
function ico(images) {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach((image, i) => {
    const entry = 6 + 16 * i;
    const size = image.readUInt32BE(16);
    header[entry] = header[entry + 1] = size;
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(image.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += image.length;
  });
  return Buffer.concat([header, ...images]);
}

const tab = artwork('tab');
await writeFile('src/app/icon.svg', tab);
await writeFile('src/app/icon.png', await png(tab, 96));
await writeFile('src/app/favicon.ico', ico(await Promise.all([16, 32, 48].map(size => png(tab, size)))));
await writeFile('src/app/apple-icon.png', await png(artwork('touch'), 180));
for (const size of [192, 512]) {
  await writeFile(`public/web-app-manifest-${size}x${size}.png`, await png(artwork('touch'), size));
}
await writeFile('public/growth-maskable.png', await png(artwork('maskable'), 512));
