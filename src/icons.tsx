import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { raw } from 'hono/html'
import type { FC } from 'hono/jsx'

// lucide-static/icons/<name>.svg を起動時に読み込んで JSX から使えるようにする。
// SVG自体は 24x24, stroke=currentColor で統一されている。

const ICON_NAMES = [
  'camera',
  'rotate-cw',
  'flip-horizontal',
  'smartphone',
  'dumbbell',
  'qr-code',
  'circle',
  'circle-dot',
] as const
export type IconName = (typeof ICON_NAMES)[number]

const projectRoot = process.env.APP_ROOT ?? process.cwd()
const iconsDir = join(projectRoot, 'node_modules', 'lucide-static', 'icons')

const icons = Object.fromEntries(
  ICON_NAMES.map((name) => [name, readFileSync(join(iconsDir, `${name}.svg`), 'utf8')])
) as Record<IconName, string>

type IconProps = {
  name: IconName
  class?: string
  size?: number
  stroke?: number
}

export const Icon: FC<IconProps> = ({ name, class: cls = '', size = 18, stroke = 2 }) => {
  let svg = icons[name]
  // width / height / stroke-width を差し替え、class を付与
  svg = svg
    .replace(/\bwidth="\d+(?:\.\d+)?"/, `width="${size}"`)
    .replace(/\bheight="\d+(?:\.\d+)?"/, `height="${size}"`)
    .replace(/\bstroke-width="\d+(?:\.\d+)?"/, `stroke-width="${stroke}"`)
  if (cls) {
    svg = svg.replace(/<svg([^>]*)>/, `<svg$1 class="${cls}">`)
  }
  return raw(svg)
}
