'use client';
import Link from 'next/link';
import { Activity, BrainCircuit, Scan, Droplets, FolderLock, FlaskConical, BookOpen, Users, LayoutDashboard } from 'lucide-react';
const links = [
  {href:'/',label:'Overview',icon:LayoutDashboard}, {href:'/eeg',label:'EEG Lab',icon:Activity}, {href:'/mri',label:'MRI Lab',icon:Scan}, {href:'/blood',label:'Blood Analytics',icon:Droplets}, {href:'/vault',label:'Private Vault',icon:FolderLock}, {href:'/research',label:'Research Library',icon:BookOpen}, {href:'/models',label:'Model Lab',icon:FlaskConical}, {href:'/team',label:'Team & Mission',icon:Users}
];
export function Sidebar(){return <aside className="sidebar"><Link href="/" className="brand"><span className="brandmark"><BrainCircuit size={22}/></span><span>NEURO<span className="mint">WEAVE</span><small>RESEARCH INTELLIGENCE</small></span></Link><div className="workspace"><span className="live-dot"/> RESEARCH WORKSPACE</div><nav>{links.map(({href,label,icon:Icon},i)=><Link className={`navlink ${i===0?'active':''}`} href={href} key={href}><Icon size={17}/>{label}{label==='Private Vault'&&<span className="lock-tag">PRIVATE</span>}</Link>)}</nav><div className="sidebar-bottom"><div className="avatar">SB</div><div><b>Samadhan Bhuse</b><small>Research workspace</small></div><span className="online"/></div></aside>}
