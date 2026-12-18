import { dataInfo } from "../hooks/dataUrl";
import taxa from '../assets/taxa.json';
import AppHeader from "./AppHeader";
import { useSelector } from "react-redux";
import { RootState } from "../store/store";

interface MapOverlayPanelProps {
  children?: React.ReactNode;
}

export default function MapOverlayPanel({ children }: MapOverlayPanelProps) {
  const dataIndex = useSelector((state: RootState) => state.species.dataIndex);
  const speciesIndex = useSelector((state: RootState) => state.species.speciesIndex);

  return (
    <div className="shadow-lg px-4 py-2 w-full flex flex-row flex-wrap items-baseline gap-x-5" style={{ background: "rgba(38, 40, 44, 0.6)" }}>
      <AppHeader />
      <div className="text-sm text-gray-200">
        <span><strong>Data:</strong> {dataInfo[dataIndex]?.label}</span>
        <span> &nbsp;|&nbsp; </span>
        <span><strong>Species:</strong> {taxa[speciesIndex].label}</span>
      </div>
      {children}
    </div>
  );
}