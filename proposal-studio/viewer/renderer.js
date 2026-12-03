// A small WebGL renderer for the venue's solid meshes and wordmark.
const T = (() => {
  class Vector3 {
    constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}
    set(x,y,z){Object.assign(this,{x,y,z});return this;}
    copy(v){Object.assign(this,v);return this;}
    add(v){this.x+=v.x;this.y+=v.y;this.z+=v.z;return this;}
    addScaledVector(v,s){return this.add(new Vector3(v.x*s,v.y*s,v.z*s));}
    sub(v){return this.addScaledVector(v,-1);}
    normalize(){const n=Math.hypot(this.x,this.y,this.z)||1;this.x/=n;this.y/=n;this.z/=n;return this;}
    cross(v){return new Vector3(this.y*v.z-this.z*v.y,this.z*v.x-this.x*v.z,this.x*v.y-this.y*v.x);}
    dot(v){return this.x*v.x+this.y*v.y+this.z*v.z;}
    get xyz(){return [this.x,this.y,this.z];}
  }
  class Color {
    constructor(value){this.setHex(typeof value==='string'?parseInt(value.slice(1),16):value);}
    setHex(value){this.rgb=[value>>16&255,value>>8&255,value&255].map(n=>n/255);}
  }
  class Group {
    position=new Vector3();
    rotation={y:0};
    visible=true;
    children=[];
    add(item){this.children.push(item);}
  }
  class PerspectiveCamera extends Group {
    constructor(fov,aspect,near,far){super();Object.assign(this,{fov,aspect,near,far});}
    lookAt(target){this.forward=new Vector3().copy(target).sub(this.position).normalize();}
  }
  class Material {
    constructor({color=0xffffff,map}={}){this.color=new Color(color);this.map=map;}
  }
  class MeshBasicMaterial extends Material { glow=true; }
  class DirectionalLight extends Group {
    constructor(color){super();this.color=new Color(color);}
  }
  class Mesh extends Group {
    constructor(geometry,material){super();Object.assign(this,{geometry,material});}
  }
  class Geometry {
    vertices=[];
    face(a,b,c,d,uv) {
      const n=new Vector3(...b).sub(new Vector3(...a)).cross(new Vector3(...c).sub(new Vector3(...a))).normalize().xyz;
      const points=d?[a,b,c,a,c,d]:[a,b,c];
      const coords=uv?[[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]:[];
      points.forEach((p,i)=>this.vertices.push(...p,...n,...(coords[i]||[0,0])));
    }
  }
  class BoxGeometry extends Geometry {
    constructor(w,h,d){super();const x=w/2,y=h/2,z=d/2;
      const a=[-x,-y,z],b=[x,-y,z],c=[x,y,z],e=[-x,y,z];
      const f=[-x,-y,-z],g=[x,-y,-z],i=[x,y,-z],j=[-x,y,-z];
      this.face(a,b,c,e);this.face(g,f,j,i);this.face(b,g,i,c);this.face(f,a,e,j);this.face(e,c,i,j);this.face(f,g,b,a);
    }
  }
  class PlaneGeometry extends Geometry {
    constructor(w,h){super();this.face([-w/2,-h/2,0],[w/2,-h/2,0],[w/2,h/2,0],[-w/2,h/2,0],true);}
  }
  class CylinderGeometry extends Geometry {
    constructor(r,b,h,s){super();const point=(i,y,radius)=>[radius*Math.cos(i*2*Math.PI/s),y,radius*Math.sin(i*2*Math.PI/s)];
      for(let i=0;i<s;i++){
        const lo=point(i,-h/2,b),hi=point(i,h/2,r),nextLo=point(i+1,-h/2,b),nextHi=point(i+1,h/2,r);
        this.face(lo,hi,nextHi,nextLo);this.face([0,h/2,0],nextHi,hi);this.face([0,-h/2,0],lo,nextLo);
      }
    }
  }
  class Shape {
    points=[];
    moveTo(x,y){this.lineTo(x,y);}
    lineTo(x,y){this.points.push([x,y]);}
    closePath(){}
  }
  class ExtrudeGeometry extends Geometry {
    constructor(shape,{depth,bevelSize}){super();
      const rings=[[-bevelSize,.90],[0,1],[depth,1],[depth+bevelSize,.90]].map(([z,scale])=>shape.points.map(([x,y])=>[x*scale,y*scale,z]));
      for(let i=0;i<shape.points.length;i++){
        const j=(i+1)%shape.points.length;
        this.face([0,0,rings[3][i][2]],rings[3][i],rings[3][j]);
        this.face([0,0,rings[0][i][2]],rings[0][j],rings[0][i]);
        for(let k=0;k<3;k++)this.face(rings[k][i],rings[k][j],rings[k+1][j],rings[k+1][i]);
      }
    }
  }
  class TorusGeometry extends Geometry {
    constructor(r,t,s,n){super();
      const point=(i,j)=>{const a=i*2*Math.PI/n,b=j*2*Math.PI/s;
        return [(r+t*Math.cos(b))*Math.cos(a),(r+t*Math.cos(b))*Math.sin(a),t*Math.sin(b)];};
      for(let i=0;i<n;i++)for(let j=0;j<s;j++)this.face(point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1));
    }
  }
  class CanvasTexture {constructor(canvas){this.canvas=canvas;}}
  const rotate=(x,y,z,s,c)=>new Vector3(c*x+s*z,y,-s*x+c*z);
  class WebGLRenderer {
    constructor(options){
      this.domElement=document.createElement('canvas');
      const gl=this.gl=this.domElement.getContext('webgl2',options);
      if(!gl)throw Error('WebGL 2 unavailable');
      const compile=(kind,code)=>{
        const shader=gl.createShader(kind);gl.shaderSource(shader,code);gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
        return shader;
      };
      const program=gl.createProgram();
      gl.attachShader(program,compile(gl.VERTEX_SHADER,`#version 300 es
        layout(location=0) in vec3 vertex;layout(location=1) in vec3 normal;layout(location=2) in vec2 uv;
        uniform vec3 origin,eye,right,up,forward;
        uniform vec2 rotation, scale, clip;
        out vec3 n;out vec2 texCoord;out float depth;
        vec3 rot(vec3 p){return vec3(rotation.y*p.x+rotation.x*p.z,p.y,-rotation.x*p.x+rotation.y*p.z);}
        void main(){vec3 p=origin+rot(vertex)-eye;
          depth=dot(p,forward);n=rot(normal);texCoord=uv;
          gl_Position=vec4(dot(p,right)*scale.x,dot(p,up)*scale.y,depth*clip.x+clip.y,depth);
        }`));
      gl.attachShader(program,compile(gl.FRAGMENT_SHADER,`#version 300 es
        precision highp float;
        uniform vec3 color, sky, light;
        uniform bool glow, textured;
        uniform sampler2D artwork;
        in vec3 n;in vec2 texCoord;in float depth;
        out vec4 pixel;
        void main(){vec3 c=color;
          if(textured){vec4 tex=texture(artwork,texCoord);if(tex.a<.25)discard;c*=tex.rgb;}
          if(!glow){float sun=max(0.,dot(normalize(n),normalize(vec3(-.5,1.,.65))));
            c*=.52+sun*(.49+light*.26);c+=vec3(.045,.027,.062);
            c+=pow(max(0.,dot(normalize(n),normalize(vec3(.08,.65,1.)))),16.)*.09*light;
          }
          pixel=vec4(mix(c,sky,1.-exp(-pow(depth*.015,2.))),1.);
        }`));
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      gl.enable(gl.DEPTH_TEST);
      this.uniform=Object.fromEntries('origin eye right up forward rotation scale clip color sky light glow textured'.split(' ').map(name=>[name,gl.getUniformLocation(program,name)]));
      this.buffers=new WeakMap();
      this.textures=new WeakMap();
    }
    setPixelRatio(r){this.ratio=r;}
    setSize(w,h){this.domElement.width=Math.max(1,w*this.ratio);this.domElement.height=Math.max(1,h*this.ratio);}
    setAnimationLoop(frame){const loop=time=>{frame(time);requestAnimationFrame(loop);};requestAnimationFrame(loop);}
    render(scene,camera){
      const gl=this.gl,u=this.uniform;
      gl.viewport(0,0,this.domElement.width,this.domElement.height);
      gl.clearColor(...scene.background.rgb,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      const f=camera.forward,r=f.cross(new Vector3(0,1,0)).normalize();
      const scale=1/Math.tan(camera.fov*Math.PI/360);
      gl.uniform3fv(u.eye,camera.position.xyz);gl.uniform3fv(u.forward,f.xyz);
      gl.uniform3fv(u.right,r.xyz);gl.uniform3fv(u.up,r.cross(f).xyz);
      gl.uniform2f(u.scale,scale/camera.aspect,scale);
      gl.uniform2f(u.clip,(camera.far+camera.near)/(camera.far-camera.near),-2*camera.far*camera.near/(camera.far-camera.near));
      gl.uniform3fv(u.sky,scene.background.rgb);
      gl.uniform3fv(u.light,scene.children.find(item=>item instanceof DirectionalLight).color.rgb);
      const draw=(item,parent,angle)=>{
        if(!item.visible)return;
        const {x,y,z}=item.position;
        const origin=rotate(x,y,z,Math.sin(angle),Math.cos(angle)).add(parent);
        const turn=angle+item.rotation.y;
        if(item.geometry)this.drawMesh(item,origin,turn);
        item.children.forEach(child=>draw(child,origin,turn));
      };
      draw(scene,new Vector3(),0);
    }
    drawMesh({geometry,material},origin,turn){
      const gl=this.gl,u=this.uniform;
      let vao=this.buffers.get(geometry);
      if(!vao){
        vao=gl.createVertexArray();gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(geometry.vertices),gl.STATIC_DRAW);
        for(const [i,size,offset] of [[0,3,0],[1,3,12],[2,2,24]]){
          gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,size,gl.FLOAT,false,32,offset);
        }
        this.buffers.set(geometry,vao);
      }
      gl.bindVertexArray(vao);
      gl.uniform3fv(u.origin,origin.xyz);gl.uniform2f(u.rotation,Math.sin(turn),Math.cos(turn));
      gl.uniform3fv(u.color,material.color.rgb);gl.uniform1i(u.glow,Boolean(material.glow));
      gl.uniform1i(u.textured,Boolean(material.map));
      if(material.map){
        let texture=this.textures.get(material.map);
        if(!texture){
          texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,material.map.canvas);
          gl.generateMipmap(gl.TEXTURE_2D);this.textures.set(material.map,texture);
        }
        gl.bindTexture(gl.TEXTURE_2D,texture);
      }
      gl.drawArrays(gl.TRIANGLES,0,geometry.vertices.length/8);
    }
  }
  return {Vector3, Color, Group,Scene:Group,PerspectiveCamera,Mesh,MeshBasicMaterial,MeshStandardMaterial:Material,
    DirectionalLight,BoxGeometry,CylinderGeometry,PlaneGeometry,Shape,ExtrudeGeometry,TorusGeometry,CanvasTexture,WebGLRenderer,
    MathUtils:{clamp:(n,min,max)=>Math.min(max,Math.max(min,n))}};
})();
