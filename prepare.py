import zipfile,xml.etree.ElementTree as ET,json
a='あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん'
z=zipfile.ZipFile('/tmp/kana-kvg.zip')
m={}
for c in a+''.join(chr(ord(c)+96) for c in a):
 f=f'kanjivg-master/kanji/{ord(c):05x}.svg'
 root=ET.fromstring(z.read(f))
 p=[e.attrib['d'] for e in root.iter('{http://www.w3.org/2000/svg}path')]
 assert p and 1<=len(p)<=5,(c,p)
 m[c]=p
assert len(m)==92
assert tuple(len(m[c]) for c in 'あおきさツシソン')==(3,3,4,3,3,3,2,2)
open('dist/kana-data.js','w').write('// KanjiVG, Ulrich Apel, CC BY-SA 3.0; stroke path data extracted.\nconst KANA = '+json.dumps(m,ensure_ascii=False)+';\n')
open('dist/ATTRIBUTION.txt','w').write('KanjiVG by Ulrich Apel. SVG path data extracted and distributed under CC BY-SA 3.0.\nhttps://github.com/KanjiVG/kanjivg\nhttps://creativecommons.org/licenses/by-sa/3.0/\n')
print(len(m),'glyphs and',sum(map(len,m.values())),'strokes')
