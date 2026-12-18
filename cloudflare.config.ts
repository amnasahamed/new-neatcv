import {defineConfig,bindings,exports} from 'cf/config'
export default defineConfig({
  worker:{
    name:'neatcv-studio',
    entrypoint:'./cloud/worker.js',
    compatibilityDate:'2026-12-18',
    compatibilityFlags:['nodejs_compat'],
    exports:{Studio:exports.durableObject({storage:'sqlite'})},
    assets:{runWorkerFirst:true},
    env:{ASSETS:bindings.assets(),BROWSER:bindings.browser(),ADMIN_PASSWORD:bindings.secret(),DATA_KEY:bindings.secret()},
    observability:{enabled:true,traces:{enabled:true,headSamplingRate:0.05}}
  }
})
