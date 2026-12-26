"""Draws the app icon as SVG: a lunchbox whose front is a monitor, with a ball
in mid-hop and its onion skins.

"any" is a rounded tile on transparency; "maskable" fills the square and keeps
the drawing inside the middle 80 %, because each system cuts its own shape.
"""
def svg(kind='any'):
    full = kind == 'maskable'; k = .8 if full else 1
    tile = '<rect width="512" height="512" fill="url(#case)"/>' if full else \
           '<rect x="16" y="16" width="480" height="480" rx="108" fill="url(#case)"/><rect x="17.500" y="17.500" width="477" height="477" rx="106.500" fill="none" stroke="#fff" stroke-opacity=".13" stroke-width="3"/>'
    hop = [(160, 326, .3), (204, 262, .55), (270, 244, 1)]      # the last one is the frame being shot
    balls = ''.join('<circle cx="%d" cy="%d" r="33" fill="url(#ball)" opacity="%s"/>' % (x, y, o) for x, y, o in hop)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<defs>
<linearGradient id="case" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b424e"/><stop offset=".5" stop-color="#252a33"/><stop offset="1" stop-color="#14171c"/></linearGradient>
<linearGradient id="box" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffcf86"/><stop offset=".3" stop-color="#ffb24c"/><stop offset="1" stop-color="#e0812a"/></linearGradient>
<linearGradient id="grip" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f7fb"/><stop offset="1" stop-color="#a9b4c6"/></linearGradient>
<linearGradient id="glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070b0d"/><stop offset="1" stop-color="#0e1a1b"/></linearGradient>
<radialGradient id="ball" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="#e9fffb"/><stop offset=".3" stop-color="#7ff0dc"/><stop offset="1" stop-color="#27a892"/></radialGradient>
</defs>
{tile}
<g transform="translate(256 256) scale({k}) translate(-256 -256)">
<path d="M186 168v-26a34 34 0 0 1 34-34h72a34 34 0 0 1 34 34v26" fill="none" stroke="url(#grip)" stroke-width="26" stroke-linejoin="round"/>
<rect x="76" y="164" width="360" height="248" rx="44" fill="#000" opacity=".4"/>
<rect x="76" y="156" width="360" height="248" rx="44" fill="url(#box)"/>
<rect x="78" y="158" width="356" height="244" rx="42" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="4"/>
<rect x="108" y="200" width="296" height="176" rx="22" fill="url(#glass)"/>
<path d="M122 370h268" stroke="#57e0c8" stroke-opacity=".5" stroke-width="5" stroke-linecap="round" transform="translate(0 -9)"/>
{balls}
<circle cx="370" cy="234" r="13" fill="#ff5468"/>
<rect x="226" y="150" width="60" height="32" rx="9" fill="url(#grip)"/>
</g>
</svg>
'''
