import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {resolve,join,dirname} from 'node:path';

export async function launchPhoneWebKit(localOnly=false) {
 const path=process.env.PW_PATH||'/home/claude/Projects/my-route-hackathon/node_modules/playwright-core';
 const libraries=join(homedir(),'tools/webkit-libs');
 try {
  process.env.LD_LIBRARY_PATH=[process.env.LD_LIBRARY_PATH,(await readFile(join(libraries,'ld-path.txt'),'utf8')).trim()].filter(Boolean).join(':');
  Object.assign(process.env,{__EGL_VENDOR_LIBRARY_DIRS:join(libraries,'root/usr/share/glvnd/egl_vendor.d'),LIBGL_ALWAYS_SOFTWARE:'1',EGL_PLATFORM:'surfaceless'});
 } catch(error){if(error.code!=='ENOENT')throw error;}
 process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS='1';
 const require=createRequire(join(resolve(path),'package.json'));
 const {webkit}=require(path);
 const launch={headless:true,...(localOnly?{proxy:{server:'http://127.0.0.1:9',bypass:'127.0.0.1,localhost'}}:{})};
 if(process.env.LIBGL_ALWAYS_SOFTWARE==='1'){
  const base=resolve(dirname(webkit.executablePath()),'minibrowser-wpe');
  launch.executablePath=resolve(base,'bin/MiniBrowser');
  launch.env={...process.env,LD_LIBRARY_PATH:[resolve(base,'lib'),resolve(base,'sys/lib'),process.env.LD_LIBRARY_PATH].join(':'),WEBKIT_EXEC_PATH:resolve(base,'bin'),WEBKIT_INJECTED_BUNDLE_PATH:resolve(base,'lib'),WEBKIT_INSPECTOR_RESOURCES_PATH:resolve(base,'share'),WEBKIT_FORCE_COMPLEX_TEXT:'1'};
 }
 return webkit.launch(launch);
}
