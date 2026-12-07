import type { ReactNode } from "react";

type FolderRowItem = {
  name: string;
  note_count: number;
};

function FolderIcon({open=false}:{open?:boolean}){
  return <svg className="folder-row-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={open?"M3.5 8.5h17a1.5 1.5 0 0 1 1.42 1.98l-2.65 7.75A2.6 2.6 0 0 1 16.81 20H5.18a2.6 2.6 0 0 1-2.58-2.29L1.5 8.5h2V6.2A2.2 2.2 0 0 1 5.7 4h4.12l2 2H18a2.2 2.2 0 0 1 2.2 2.2v.3":"M3.5 20A2.5 2.5 0 0 1 1 17.5v-11A2.5 2.5 0 0 1 3.5 4h6.32l2 2h8.68A2.5 2.5 0 0 1 23 8.5v9a2.5 2.5 0 0 1-2.5 2.5z"}/></svg>;
}

function ChevronIcon({expanded}:{expanded:boolean}){
  return <svg className="folder-chevron-icon" viewBox="0 0 20 20" aria-hidden="true"><path d={expanded?"m5 7.5 5 5 5-5":"m7.5 5 5 5-5 5"}/></svg>;
}

export function FolderRow({folder,child=false,expanded=false,hasChildren=false,selected=false,onSelect,onToggle,menuLabel,children}:{folder:FolderRowItem;child?:boolean;expanded?:boolean;hasChildren?:boolean;selected?:boolean;onSelect:()=>void;onToggle?:()=>void;menuLabel:string;children:ReactNode}){
  return <div className={`note-folder-row ${child?"is-child":"is-root"}`}>
    {hasChildren&&onToggle?<button type="button" aria-label={expanded?`Свернуть ${folder.name}`:`Раскрыть ${folder.name}`} className="folder-toggle" onClick={onToggle}><ChevronIcon expanded={expanded}/></button>:<span className="folder-toggle-spacer" aria-hidden="true"/>}
    <button type="button" className={`note-folder-main ${selected?"is-active":""}`} onClick={onSelect}><FolderIcon open={!child&&expanded}/><b>{folder.name}</b><small>{folder.note_count}</small></button>
    <details className="folder-row-menu"><summary aria-label={menuLabel}>•••</summary><div>{children}</div></details>
  </div>;
}
