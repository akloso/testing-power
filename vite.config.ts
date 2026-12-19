import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
const base='/testing-power/';
export default defineConfig({
  base,
  plugins:[
    {name:'paperflow-static-routes',configureServer(server){
      server.middlewares.use((req,_res,next)=>{
        const url=req.url??'';
        const path=url.split('?')[0];
        if(path===base||path===base.slice(0,-1)||(/^\/testing-power\/[a-z0-9-]+\/?$/).test(path)) req.url=base+'app/index.html';
        next();
      });
    }},
    react(),
  ],
  build:{rollupOptions:{input:'app/index.html'}},
});
