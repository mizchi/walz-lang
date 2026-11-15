import {createFixtureServer} from '../support/server.mjs';
import {testPort} from '../support/environment.mjs';
import {mkdir,rm,copyFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {build as native} from '../../runtime/build-js-native.mjs';
import {build as core} from '../../runtime/build-core.mjs';
import {build as component} from '../../runtime/build.mjs';
import {bundle} from '../../runtime/flatbuffers-size.mjs';
const root=resolve(process.env.WALZ_JS_NATIVE_TEST_ROOT ?? 'target/js-native-browser');await mkdir(root,{recursive:true});
for(const mode of ['utf8','js-strings']){
 const source=join(root,mode),output=join(root,mode+'-bundled');
 await native('examples/flatbuffers/main.walz',source,{mode});
 await native('tests/component-fixtures/js-native.walz',join(root,mode+'-values'),{mode});
 await native('tests/component-fixtures/utf8-views.walz',join(root,mode+'-utf8-views'),{mode});
 await rm(output,{recursive:true,force:true});await mkdir(output);
 const result=await bundle(`export {instantiate} from ${JSON.stringify(join(source,'index.js'))};`,'codec',output);
 await copyFile(join(source,'native.wasm'),join(output,'codec-js/native.wasm'));
 await writeFile(join(output,'entry.json'),JSON.stringify({entry:result.entry}));
}
for(const [name,build]of [['core',core],['component',component]]){
 await build('examples/flatbuffers/main.walz',join(root,name));
 await build('tests/component-fixtures/event-loop.walz',join(root,name+'-async'));
}
createFixtureServer({root, title:'JS native experiment'})
  .listen(testPort('WALZ_JS_NATIVE_TEST_PORT', 41741), '127.0.0.1');
