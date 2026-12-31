from pathlib import Path as P
import re,base64,json
p=P('node_modules')
icons={}
for name in 'globe ellipsis-vertical inbox image image-off list-filter check-check layout-dashboard calendar-days route file-text settings moon sun upload plus bell chevron-down chevron-right chevron-left check clock-3 timer wallet list-checks circle-check calendar-check-2 map-pin truck pencil x trash-2 copy undo-2 file-up search rotate-ccw triangle-alert download lock-keyhole archive log-out user-round database info history arrow-up-right list calendar-range circle-help banknote coffee calendar-clock menu circle-dollar-sign clipboard-check bookmark files printer briefcase-business cloud-moon circle-alert file-check-2 calendar-plus-2 refresh-cw hard-drive lock-keyhole-open external-link chart-no-axes-column'.split():
 path=p/f'lucide-static/icons/{name}.svg'
 if not path.exists():print(name);continue
 icons[name]=path.read_text().split('>\n',1)[1].split('>',1)[1].split('</svg>')[0].strip()
font=base64.b64encode((p/'@fontsource-variable/inter/files/inter-latin-wght-normal.woff2').read_bytes()).decode()
licenses='\n'.join((p/n/'LICENSE').read_text() for n in ('lucide-static','@fontsource-variable/inter'))
out=P('src/page.html').read_text().replace('STYLEHERE',(P('src/style.css').read_text()+'\n'+P('src/schedule.css').read_text()+'\n'+P('src/themes.css').read_text()+'\n'+P('src/abroad.css').read_text()).replace('FONTHERE',font)).replace('JSHERE','const icons='+json.dumps(icons)+';const foreignRates='+P('src/foreign.json').read_text()+';\n'+'\n'.join(P('src', f).read_text() for f in ('jobs.js','themes.js','statistics.js','import.js','tour-review.js','backups.js','rules.js','travel.js','abroad.js','declaration.js','schedule.js','app.js'))).replace('LICENSES',licenses.replace('--','–'))
P('dist').mkdir(exist_ok=True)
P('dist/index.html').write_text(out)
