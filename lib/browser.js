import MarkdownIt from 'markdown-it';
import katex from '@traptitech/markdown-it-katex';
import DOMPurify from 'dompurify';
import {diffLines} from 'diff';
import {createIcons,Search,ArrowUpRight,ArrowRight,ArrowLeft,Sun,Moon,Monitor,SquarePen,PenLine,NotebookPen,BookOpen,Folder,Files,FileText,Star,Pin,ArchiveRestore,Trash2,History,Plus,X,ChevronDown,ChevronUp,Settings2,Link2,CodeXml,Eye,Maximize2,Minimize2,SlidersHorizontal,PanelLeft,PanelRight,Ellipsis,Bookmark,Globe,GripVertical,List,ListCollapse,AlignLeft,AlignRight,AlignCenter,Image,Table2,Heading2,Bold,Italic,Quote,Copy,Check,Download,WrapText,TextCursorInput,Clock,Cloud,Undo2,Redo2,Menu,ArrowUp,ArrowDown,Expand,Save,ChevronRight,FolderOpen,Network,Images,Replace,Columns2,ListChecks,FilePlus2,ChevronsUpDown,PanelLeftClose,FolderPlus,FolderInput,LocateFixed,CornerLeftUp,FolderTree} from 'lucide';
import {forceSimulation,forceLink,forceManyBody,forceCollide,forceCenter} from 'd3-force';
import notes from './notes';
import layout from '../scripts/table-layout';
const icons={Search,ArrowUpRight,ArrowRight,ArrowLeft,Sun,Moon,Monitor,SquarePen,PenLine,NotebookPen,BookOpen,Folder,Files,FileText,Star,Pin,ArchiveRestore,Trash2,History,Plus,X,ChevronDown,ChevronUp,Settings2,Link2,CodeXml,Eye,Maximize2,Minimize2,SlidersHorizontal,PanelLeft,PanelRight,Ellipsis,Bookmark,Globe,GripVertical,List,ListCollapse,AlignLeft,AlignRight,AlignCenter,Image,Table2,Heading2,Bold,Italic,Quote,Copy,Check,Download,WrapText,TextCursorInput,Clock,Cloud,Undo2,Redo2,Menu,ArrowUp,ArrowDown,Expand,Save,ChevronRight,FolderOpen,Network,Images,Replace,Columns2,ListChecks,FilePlus2,ChevronsUpDown,PanelLeftClose,FolderPlus,FolderInput,LocateFixed,CornerLeftUp,FolderTree};
const md = new MarkdownIt({html:true,linkify:true}).use(katex,{throwOnError:false,trust:false});
window.Field = {...notes, forceSimulation,forceLink,forceManyBody,forceCollide,forceCenter, parse:text=>md.parse(text,{}), diffLines, markdown:text=>layout(md.render(text)), sanitize:html=>DOMPurify.sanitize(html,{FORBID_TAGS:['style','form','input','button','textarea','iframe','object','select','video','audio'],SANITIZE_NAMED_PROPS:true}),
 icons:()=>{
   createIcons({icons,attrs:{width:17,height:17,'stroke-width':1.7,'aria-hidden':'true'}});
   document.querySelectorAll('svg[data-lucide]').forEach(el=>el.removeAttribute('data-lucide'));
 }};
