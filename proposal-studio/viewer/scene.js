
const viewer = document.querySelector('#viewer');
const setText = (id, value) => document.getElementById(id).textContent = value;
const show = (id, visible) => document.getElementById(id).hidden = !visible;
const selected = (buttons, value, field) => buttons.forEach(button =>
  button.setAttribute('aria-pressed', button.dataset[field] === value));

try {
  const renderer = new T.WebGLRenderer({antialias:true, preserveDrawingBuffer:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', 'Venue view. Use arrow keys to turn and plus or minus to zoom.');
  viewer.prepend(renderer.domElement);
  start(renderer);
} catch (error) {
  show('notice', true);
  document.querySelectorAll('.side button, #reset').forEach(button => button.disabled = true);
  setText('hint', 'Static preview');
  console.error(error);
}

function start(renderer) {
  const scene = new T.Scene();
  scene.background = new T.Color('#1a151e');
  const camera = new T.PerspectiveCamera(46, 1, .08, 160);
  const key = new T.DirectionalLight(0xffc0a0, 2.1);
  scene.add(key);

  const mat = (color) =>
    new T.MeshStandardMaterial({color});
  const lit = new T.MeshBasicMaterial({color:parseInt(project.accent.slice(1),16)});
  const edge = new T.MeshBasicMaterial({color:0x8d536a});
  const floor = mat(0x463340);
  const wall = mat(0x261e31);
  const dark = mat(0x241b29);
  const gold = mat(0xcc8558);
  const cloth = mat(0x855f76);
  const velvet = mat(0x683649);
  const white = mat(0xffdfc6);
  const venue = new T.Group();
  const enclosure = new T.Group();
  venue.add(enclosure);
  scene.add(venue);

  function mesh(group, geometry, material, x, y, z) {
    const item = new T.Mesh(geometry, material);
    item.position.set(x,y,z);
    group.add(item);
    return item;
  }
  const box = (g, x,y,z,w,h,d,m) => mesh(g,new T.BoxGeometry(w,h,d),m,x,y,z);
  const cylinder = (g,x,y,z,r,h,m,sides=32) => mesh(g,new T.CylinderGeometry(r,r,h,sides),m,x,y,z);
  box(venue,0,-.35,0,25,.65,28,dark);
  box(venue,0,-.03,0,24.8,.12,27.8,floor);
  for (let z=-13;z<=13;z+=1) box(venue,0,.037,z,24.6,.006,.012,wall);
  for (const x of [-1.75,1.75]) box(venue,x,.05,2,.028,.018,19,lit);
  for (const x of [-12.25,12.25]) box(venue,x,.07,0,.035,.045,27.6,edge);
  box(venue,0,2.2,-13.65,24.6,4.45,.36,wall);
  box(enclosure,0,2.4,13.65,24.6,4.8,.25,wall);
  box(enclosure,0,4.9,0,24.7,.2,27.5,wall);
  for (const x of [-12.24,12.24]) {
    box(enclosure,x,2.4,0,.20,4.8,27.3,wall);
    for(let z=-12;z<=12;z+=3) {
      box(venue,x,1.38,z,.26,2.76,.26,dark);
      box(venue,x*.985,1.48,z,.05,2,.05,lit);
    }
  }
  for (let x=-11;x<=11;x+=2) {
    box(venue,x,2,-13.4,.34,4,.16,dark);
    box(venue,x,2,-13.29,.042,3.4,.06,lit);
  }
  box(venue,0,.32,-9,12.6,.61,5.8,dark);
  box(venue,0,.64,-6.13,12.6,.07,.052,lit);
  for (let n=0;n<3;n++) box(venue,0,.09+n*.075,-5.55-n*.23,3.1,.18+n*.15,.75,dark);
  box(venue,0,2.55,-12.38,9.5,3.8,.2,gold);
  box(venue,0,2.55,-12.25,9.32,3.61,.12,dark);
  for(const x of [-7.4,7.4]) {
    box(venue,x,2.2,-10,1.7,4.38,.8,dark);
    for (let y=.4;y<4.4;y+=.34) box(venue,x,y,-9.57,1.54,.038,.028,edge);
  }
  for(const {x,z} of project.tables) {
    cylinder(venue,x,.53,z,1.04,.10,cloth);
    cylinder(venue,x,.27,z,.25,.51,gold);
    cylinder(venue,x,.68,z,.10,.22,lit,12);
    for(let i=0;i<project.seats;i++) {
      const a = i*Math.PI*2/project.seats;
      const dx = Math.cos(a), dz = Math.sin(a);
      cylinder(venue,x+dx*.71,.592,z+dz*.71,.14,.024,white);
      const seat = new T.Group();
      seat.position.set(x+dx*1.36,0,z+dz*1.36);
      seat.rotation.y = Math.atan2(dx,dz);
      venue.add(seat);
      box(seat,0,.29,0,.48,.54,.45,dark);
      box(seat,0,.55,0,.51,.14,.5,velvet);
      box(seat,0,.72,.20,.51,.38,.10,velvet);
    }
  }
  for(const x of [-2.55,2.55]) {
    box(venue,x,1.54,10,.25,3.08,.32,gold);
    box(venue,x*.953,1.54,10,.057,3.08,.33,lit);
  }
  box(venue,0,3.1,10,5.35,.24,.35,gold);
  box(venue,0,3.0,10.2,5.13,.055,.05,lit);
  for (const x of [6.4,10.2]) {
    box(venue,x,.36,10,1.1,.66,4,velvet);
    box(venue,x+.44*(x>8?1:-1),.64,10,.24,.72,4,dark);
  }
  cylinder(venue,8.3,.36,10,.74,.68,dark);
  cylinder(venue,8.3,.72,10,.75,.08,gold);
  for (const x of [-8.3,-6.8]) cylinder(venue,x,.58,10,.62,1.1,dark);

  const branding = new T.Group();
  scene.add(branding);
  const logoGeometry = new T.Shape();
  for(let i=0;i<8;i++) {
    const a=Math.PI/2 + i*Math.PI/4;
    const r=i%2===0?1.3:.38;
    const point=[Math.cos(a)*r,Math.sin(a)*r];
    if(i===0) logoGeometry.moveTo(...point);
    else logoGeometry.lineTo(...point);
  }
  logoGeometry.closePath();
  const emblem = mesh(branding,new T.ExtrudeGeometry(logoGeometry,{
    depth:.28, bevelEnabled:true, bevelSize:.08, bevelThickness:.055, bevelSegments:3
  }),gold,0,2.25,0);
  const ring = mesh(branding,new T.TorusGeometry(1.73,.026,12,80),lit,0,2.25,0);
  cylinder(branding,0,-.11,0,2.34,.22,dark,80);
  const wordCanvas = document.createElement('canvas');
  wordCanvas.width=1024; wordCanvas.height=256;
  const ctx=wordCanvas.getContext('2d');
  ctx.font='bold 120px Georgia'; ctx.fillStyle='#ffccab'; ctx.textAlign='center';
  ctx.fillText(project.title.toLocaleUpperCase(),512,162,940);
  const texture=new T.CanvasTexture(wordCanvas);
  const signMaterial=new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false});
  if (project.logo) {
    const image = new Image();
    image.onload = () => {
      ctx.clearRect(0, 0, 1024, 256);
      const scale = Math.min(570/image.naturalWidth, 218/image.naturalHeight);
      const w = image.naturalWidth*scale, h = image.naturalHeight*scale;
      ctx.drawImage(image, (1024-w)/2, (256-h)/2, w, h);
      const previous = renderer.textures.get(texture);
      if (previous) renderer.gl.deleteTexture(previous);
      renderer.textures.delete(texture);
    };
    image.src = project.logo;
  }
  mesh(branding,new T.PlaneGeometry(4.25,1.06),signMaterial,0,.30,1.18);
  mesh(venue,new T.PlaneGeometry(8.2,2.05),signMaterial,0,2.71,-12.17);

  const spots = {
    entrance:{label:'Arrival arch', copy:project.arrival, eye:[0,1.72,12.2], aim:[0,1.4,7.4], orbit:[0,.65,9.4]},
    stage:{label:'Main stage', copy:project.stage, eye:[0,1.72,-4.3], aim:[0,2.5,-12.2], orbit:[0,1,-8.8]},
    dining:{label:'Dining layout', copy:`${project.tables.length} round tables seat ${project.tables.length*project.seats} guests in this configuration.`, eye:[0,1.72,2.3], aim:[-5,1.25,1], orbit:[0,0,1.2]},
    lounge:{label:'Guest lounge', copy:'A soft seating area gives guests a place to gather near the entrance.', eye:[7,1.72,7.1], aim:[8.3,.8,10.2], orbit:[8.3,.4,10]}
  };
  const modes = document.querySelectorAll('[data-mode]');
  const spotButtons = document.querySelectorAll('[data-spot]');
  const canvas = renderer.domElement;
  let mode, spot, xAngle, yAngle, distance, anchor, drag;
  const prefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = prefersReducedMotion.matches;
  let violet = false;
  let motionTime = 0;
  function updateMotionButton() {
    document.querySelector('#motion').setAttribute('aria-pressed', paused);
    setText('motion',paused?'Play motion':'Pause motion');
  }
  updateMotionButton();

  function choose(nextMode, nextSpot = '') {
    mode=nextMode;
    resize();
    spot=nextSpot || (mode==='tour'?'entrance':'');
    selected(modes,mode,'mode');
    selected(spotButtons,spot,'spot');
    show('scene-controls',mode!=='brand');
    show('brand-controls',mode==='brand');
    branding.visible = mode==='brand';
    venue.visible = mode!=='brand';
    enclosure.visible = mode==='tour';
    setText('view-title', {model:'Venue model',tour:'360° walkthrough',brand:'Brand in motion'}[mode]);
    setText('hint', {model:'Drag to orbit · Scroll to zoom',tour:'Drag to look around · Choose a viewpoint',brand:'Drag to orbit · Scroll to zoom'}[mode]);
    const area=spots[spot];
    setText('feature', area?.label || (mode==='brand'?'Brand emblem':project.venue));
    setText('description', area?.copy || (mode==='brand'?project.branding:'See the stage, dinner layout and guest circulation together.'));
    if(mode==='tour') {
      anchor=new T.Vector3(...area.eye);
      const direction=new T.Vector3(...area.aim).sub(anchor).normalize();
      xAngle=Math.atan2(direction.x,direction.z);
      yAngle=Math.asin(direction.y);
      distance=1;
      return;
    }
    anchor=new T.Vector3(...(mode==='brand'?[0,1.8,0]:area?.orbit||[0,.35,-.8]));
    xAngle=mode==='brand'?.30:.43;
    yAngle=mode==='brand'?.14:.70;
    distance=mode==='brand'?8.2:area?19:47;
  }

  modes.forEach(button=>button.onclick=()=>choose(button.dataset.mode));
  spotButtons.forEach(button=>button.onclick=()=>choose(mode,button.dataset.spot));
  document.querySelector('#reset').onclick=()=>choose(mode,spot);
  document.querySelector('#motion').onclick=()=>{
    paused=!paused;
    updateMotionButton();
  };
  document.querySelector('#lighting').onclick=event=>{
    violet=!violet;
    lit.color.setHex(violet?0xb6a4ff:parseInt(project.accent.slice(1),16));
    key.color.setHex(violet?0xa9a3ff:0xffc0a0);
    event.currentTarget.setAttribute('aria-pressed',violet);
    setText('lighting',violet?'Project lighting':'Violet lighting');
  };
  function turn(dx,dy) {
    xAngle-=dx;
    yAngle=T.MathUtils.clamp(yAngle+dy,mode==='tour'?-1.5:.08,1.5);
  }
  function zoom(delta) {
    distance=T.MathUtils.clamp(distance*Math.exp(delta),mode==='brand'?4.6:7,mode==='brand'?16:70);
  }
  canvas.onpointerdown=event=>{
    if (!event.isPrimary || event.button!==0) return;
    canvas.setPointerCapture(event.pointerId);
    drag={id:event.pointerId,x:event.clientX,y:event.clientY};
  };
  canvas.onpointermove=event=>{
    if (drag?.id!==event.pointerId) return;
    turn((event.clientX-drag.x)*.008,(event.clientY-drag.y)*.008*(mode==='tour'?-1:1));
    drag={id:drag.id,x:event.clientX,y:event.clientY};
  };
  canvas.onlostpointercapture=()=>{drag=null;};
  canvas.addEventListener('wheel',event=>{
    if(mode==='tour') return;
    event.preventDefault();
    zoom(Math.sign(event.deltaY)*.09);
  },{passive:false});
  canvas.onkeydown=event=>{
    const actions={
      ArrowLeft:()=>turn(.10,0),ArrowRight:()=>turn(-.10,0),
      ArrowUp:()=>turn(0,.10),ArrowDown:()=>turn(0,-.10)
    };
    if(mode!=='tour') Object.assign(actions,{'+':()=>zoom(-.12),'=':()=>zoom(-.12),'-':()=>zoom(.12)});
    if(!Object.hasOwn(actions,event.key)) return;
    event.preventDefault();
    actions[event.key]();
  };
  function resize() {
    const {width,height}=viewer.getBoundingClientRect();
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    camera.fov=mode==='tour'?65:width/height<1?65:46;
  }
  new ResizeObserver(resize).observe(viewer);
  resize();
  choose('model');
  let previousTime;
  renderer.setAnimationLoop(time=>{
    const dt=Math.min(.05,(time-(previousTime??time))/1000);
    previousTime=time;
    if(mode==='brand'&&!paused) motionTime+=dt;
    emblem.rotation.y=motionTime*1.05;
    ring.rotation.y=.4+Math.sin(motionTime*.75)*.55;
    const direction = new T.Vector3(Math.sin(xAngle)*Math.cos(yAngle),Math.sin(yAngle),Math.cos(xAngle)*Math.cos(yAngle));
    if(mode==='tour') {
      camera.position.copy(anchor);
      camera.lookAt(direction.add(anchor));
    } else {
      camera.position.copy(anchor).addScaledVector(direction,distance);
      camera.lookAt(anchor);
    }
    renderer.render(scene,camera);
    canvas.dataset.ready='true';
  });
}
