import importlib.util,json,unittest
from unittest.mock import patch
from pathlib import Path
HERE=Path(__file__).resolve().parent
def module(name):
    spec=importlib.util.spec_from_file_location("i18n_"+name,HERE/(name+".py"))
    result=importlib.util.module_from_spec(spec);spec.loader.exec_module(result);return result
builder=module("translate")
extractor=module("extract")
class TranslationSafety(unittest.TestCase):
    def test_mathematical_notation_is_atomic_and_cannot_change(self):
        source='Use 3t²−2t³, t², 1−(1−t)² and 2√(km) with damping ratio ζ; ζ = 1 is critical.'
        masked,saved=builder.protect(source)
        for token in ['3t²−2t³','t²','1−(1−t)²','2√(km)','ζ']:
            self.assertNotIn(token,masked)
        self.assertIn('3t²−2t³',saved)
        self.assertIn('2√(km)',saved)
        self.assertEqual(builder.restore(masked,saved),source)
        for changed in [source.replace('ζ','ξ'),source.replace('3t²−2t³','3t²−2−t³'),source.replace('2√(km)','2√(км)'),source.replace('1−(1−t)²','1−(1+t)²')]:
            with self.subTest(changed=changed):
                self.assertFalse(builder.valid(source,changed))
                self.assertIn('altered-math-notation',builder.quality_issues(source,changed))
        self.assertEqual(builder.quality_issues(source,'3t²−2t³、t²、1−(1−t)²、2√(km)と減衰比ζを使います。ζ = 1は臨界減衰です。'),[])

    def test_complete_prose_cannot_silently_remain_in_english(self):
        source='The same character should move smoothly when the camera follows a nearby target.'
        self.assertIn('unchanged-prose',builder.quality_issues(source,source))
        self.assertEqual(builder.quality_issues(source,'同じキャラクターが、近くの対象をカメラで追っている間も滑らかに動く必要があります。'),[])
        self.assertEqual(builder.quality_issues('GPU CPU HDR UI API','GPU CPU HDR UI API'),[])
        code='```ts\nconst text = "The same character should move smoothly when the camera follows a nearby target.";\n```'
        self.assertEqual(builder.quality_issues(code,code),[])

    def test_code_urls_paths_html_and_values_never_leave_unprotected(self):
        b=chr(96)
        source='Use '+b+'_Color'+b+' with <a href="https://example.test/source">source</a>, Assets/Models/Quinn.glb and {count}; keep {0} at 0.25 and normalize(N).'
        masked,saved=builder.protect(source)
        for secret in ['_Color','https://example.test/source','Assets/Models/Quinn.glb','{count}','{0}','0.25','normalize(N)','<a href']:
            self.assertNotIn(secret,masked)
        self.assertEqual(builder.restore(masked,saved),source)
    def test_cjk_adjacent_technical_identifiers_are_valid(self):
        self.assertTrue(builder.valid('Render with GPU and MSAA.','GPUとMSAAで描画します。'))
        self.assertFalse(builder.valid('Render with GPU and MSAA.','GPUで描画します。'))
    def test_marker_removal_and_duplication_are_rejected(self):
        masked,saved=builder.protect('Copy {count} with GPU.')
        with self.assertRaises(ValueError):builder.restore(masked.replace('⟪P000⟫',''),saved)
        with self.assertRaises(ValueError):builder.restore(masked+' ⟪P000⟫',saved)
    def test_numbered_and_named_placeholders_keep_exact_identity(self):
        source='Showing {count} of {total}; model {0}, speed {1}.'
        masked,saved=builder.protect(source)
        restored=builder.restore(masked,saved)
        self.assertEqual(source,restored)
        self.assertFalse(builder.valid(source,restored.replace('{count}','{number}')))
    def test_template_expressions_are_balanced_and_not_sent_as_code(self):
        b=chr(96);d=chr(36)
        source=b+'Showing '+d+'{items.map(x => ({ value: x.id })).length} of '+d+'{total}'+b
        self.assertEqual(extractor.decode(source),'Showing {0} of {1}')
        self.assertEqual(extractor.decode(b+'Item '+d+'{format("}")}'+b),'Item {0}')
    def test_fenced_code_survives_without_being_translated(self):
        b=chr(96)*3
        source='Example:\n'+b+'glsl\nvoid main() { }\n'+b
        masked,saved=builder.protect(source)
        self.assertNotIn('void main',masked)
        self.assertEqual(builder.restore(masked,saved),source)
    def test_locale_quotes_keep_slot_identity(self):
        self.assertEqual(builder.restore('Text „P000“ and «P001».',['GPU','{count}']),'Text GPU and {count}.')
        self.assertEqual(builder.restore('⟪000⟫',['RTS']),'RTS')
        with self.assertRaises(ValueError):builder.restore('„P000“ and „P000“',['GPU'])
    def test_written_numbers_can_become_digits_without_losing_source_values(self):
        self.assertTrue(builder.valid('A 3D table uses all three channels.','3D 表使用全部 3 个通道。'))
        self.assertFalse(builder.valid('Set {count} to 0.25.','将 {count} 设为 0.5。'))
    def test_double_brace_prompt_tokens_are_atomic(self):
        masked,saved=builder.protect('Enable {{enabled}} at {{strength}}.')
        self.assertNotIn('{',masked)
        self.assertEqual(saved,['{{enabled}}','{{strength}}'])
        self.assertEqual(builder.restore(masked,saved),'Enable {{enabled}} at {{strength}}.')
    def test_unclosed_and_tilde_fences_are_excluded_from_request_prose(self):
        b=chr(96)*3
        self.assertEqual(extractor.strip_fenced_code('Intro\n\n'+b+'glsl\nvoid main() { }'),'Intro\n\n\n')
        self.assertEqual(extractor.strip_fenced_code('Intro\n~~~glsl\nvoid main() { }\n~~~\nAfter'),'Intro\n\n\nAfter')
        for source in [b+'glsl\nvoid main() { }','~~~glsl\nvoid main() { }']:
            masked,saved=builder.protect(source)
            self.assertNotIn('void main',masked)
            self.assertEqual(builder.restore(masked,saved),source)
    def test_long_fences_do_not_end_at_shorter_inner_fences(self):
        b=chr(96)
        source=b*4+'markdown\n'+b*3+'glsl\nvoid main() { }\n'+b*3+'\n'+b*4
        masked,saved=builder.protect(source)
        self.assertEqual(len(saved),1)
        self.assertNotIn('void main',masked)
        self.assertEqual(builder.restore(masked,saved),source)
        self.assertEqual(extractor.strip_fenced_code(source),'\n\n')
    def test_provider_batch_bracket_depth_never_leaks_into_translations(self):
        for depth in range(2,7):
            with self.subTest(depth=depth):
                result='['*depth+'0000'+']'*depth+'\n첫 번째\n'+'['*depth+'0001'+']'*depth+'\n두 번째'
                with patch.object(builder,'request',return_value=result):
                    translated=builder.translate_batch(['First','Second'],'ko',1)
                self.assertEqual(translated,{'First':'첫 번째','Second':'두 번째'})
    def test_single_line_ui_rejects_wrappers_newlines_and_markers(self):
        for target in [']\n수묵 참격\n[','수묵\n참격','수묵 참격 [[0001]]','수묵 ⟪P000⟫','수묵 P000']:
            with self.subTest(target=target):
                self.assertTrue(builder.quality_issues('Ink Slash',target))
        self.assertEqual(builder.quality_issues('Ink Slash','수묵 참격'),[])
        self.assertEqual(builder.quality_issues('Line one\nLine two','첫 줄\n둘째 줄'),[])
        self.assertEqual(builder.quality_issues('Range [0, 1]','범위 [0, 1]'),[])
    def test_all_published_dictionary_values_preserve_text_shape(self):
        for path in builder.MESSAGES.glob('*.json'):
            values=json.loads(path.read_text(encoding='utf-8'))
            issues=[(source,builder.quality_issues(source,target)) for source,target in values.items()
                    if builder.quality_issues(source,target)]
            self.assertEqual(issues,[],path.name)
    def test_runtime_gallery_and_urp_wording_are_published_in_every_locale(self):
        seed=json.loads((HERE/'runtime-strings.json').read_text(encoding='utf-8'))
        keys={text.strip() for text in seed['strings']}
        for locale in builder.LOCALES:
            values=json.loads((builder.MESSAGES/(locale+'.json')).read_text(encoding='utf-8'))
            self.assertEqual(keys-set(values),set(),locale)
            for title in seed['galleryTitles']:
                self.assertEqual(builder.quality_issues(title,values[title]),[],(locale,title))
    def test_reviewed_ink_slash_and_shader_stripping_are_not_overwritten(self):
        reviewed=json.loads((HERE/'overrides.json').read_text(encoding='utf-8'))['entries']
        for locale in builder.LOCALES:
            values=json.loads((builder.MESSAGES/(locale+'.json')).read_text(encoding='utf-8'))
            for source in ['Ink Slash','Retained','Stripped','{count} retained','{count} stripped','{retained} / {total} sample variants retained']:
                self.assertEqual(values[source],reviewed[source][locale],(locale,source))
        self.assertEqual(reviewed['Ink Slash']['ko'],'수묵 참격')
        self.assertEqual(reviewed['{count} stripped']['ja'],'{count} 個を除外')
    def test_reviewed_labels_cover_every_supported_locale(self):
        data=json.loads((HERE/'overrides.json').read_text(encoding='utf-8'))['entries']
        required=['Normal','Translation','Term','Glossary','Material','Emission','Specular','Roughness','Metalness','Rendering','Prompt','Play','Pause','Reset','Preview scene','Effect parameters']
        for key in required:
            self.assertEqual(set(data[key]),set(builder.LOCALES))
            self.assertTrue(all(isinstance(v,str) and v.strip() for v in data[key].values()))
        terms=json.loads((HERE.parents[1]/'website/content/terms.json').read_text(encoding='utf-8'))
        for term in terms:
            self.assertEqual(set(data[term['title']['en']]),set(builder.LOCALES))
        self.assertEqual(data['Normal']['ja'],'法線')
        self.assertEqual(data['Translation']['ja'],'平行移動')
if __name__=='__main__':unittest.main()
