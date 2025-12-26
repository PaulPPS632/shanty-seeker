"use client";

import { useState } from "react";
import { Input } from "@heroui/input";
import { Button } from "@heroui/button";
import { Card, CardBody } from "@heroui/card";
import { Image } from "@heroui/image";
import { 
  Modal, 
  ModalContent, 
  ModalHeader, 
  ModalBody, 
  ModalFooter,
  useDisclosure
} from "@heroui/modal";
import { Chip } from "@heroui/chip";
import Barcode from "react-barcode";
import { Person, RipleyCampaign, Cupone } from "@/types";
import { title } from "@/components/primitives";
import { ENVIRONMENT } from "@/environment/environment";

export default function Home() {
  const [filters, setFilters] = useState({
    dni: "",
    nombres: "",
    paterno: "",
    materno: "",
  });
  const [results, setResults] = useState<Person[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [photoLoading, setPhotoLoading] = useState<Record<string, boolean>>({});
  
  // Ripley logic
  const {isOpen, onOpen, onOpenChange} = useDisclosure();
  const [ripleyData, setRipleyData] = useState<RipleyCampaign | null>(null);
  const [ripleyLoading, setRipleyLoading] = useState(false);
  const [selectedPerson, setSelectedPerson] = useState<Person | null>(null);

  // PDF Logic
  const {isOpen: isPdfOpen, onOpen: onPdfOpen, onOpenChange: onPdfOpenChange} = useDisclosure();
  const [pdfUrl, setPdfUrl] = useState<string>("");

  const handleSearch = async () => {
    setLoading(true);
    setError("");
    setResults([]);
    try {
      const queryParams = new URLSearchParams();
      if (filters.dni) queryParams.append("dni", filters.dni);
      if (filters.nombres) queryParams.append("nombres", filters.nombres);
      if (filters.paterno) queryParams.append("paterno", filters.paterno);
      if (filters.materno) queryParams.append("materno", filters.materno);

      const queryString = queryParams.toString();
      if (!queryString) {
        setLoading(false);
        return; 
      }

      const response = await fetch(`${ENVIRONMENT.BACK}/api/padron/search?${queryString}`);
      if (!response.ok) throw new Error(`Error ${response.status}`);
      const data = await response.json();
      setResults(Array.isArray(data) ? data : data ? [data] : []);
    } catch (err) {
      console.error(err);
      setError("Error al buscar. Verifique el backend.");
    } finally {
      setLoading(false);
    }
  };

  const handleGetPhoto = async (dni: string) => {
    setPhotoLoading(prev => ({ ...prev, [dni]: true }));
    try {
      const response = await fetch(`${ENVIRONMENT.BACK}/api/padron/photo-cached/${dni}`);
      if (!response.ok) throw new Error("Error");
      const data = await response.json();
      const photoBase64 = data.foto || data.image || (typeof data === 'string' ? data : null);
      if (photoBase64) {
        setResults(prev => prev.map(p => p.dni === dni ? { ...p, foto: photoBase64 } : p));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setPhotoLoading(prev => ({ ...prev, [dni]: false }));
    }
  };

  const handleRipley = async (person: Person) => {
    setSelectedPerson(person);
    setRipleyLoading(true);
    setRipleyData(null);
    onOpen(); // Open modal immediately to show loading state
    try {
      const response = await fetch(`${ENVIRONMENT.BACK}/api/external-campaigns?dni=${person.dni}`);
      if (!response.ok) throw new Error("Error fetching Ripley data");
      const data = await response.json();
      setRipleyData(data);
    } catch (err) {
      console.error(err);
    } finally {
      setRipleyLoading(false);
    }
  };

  const handlePdf = (person: Person) => {
    setPdfUrl(`${ENVIRONMENT.BACK}/api/coupons-pdf?dni=${person.dni}`);
    onPdfOpen();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleSearch();
  };

  return (
    <section className="flex flex-col items-center justify-start gap-8 py-8 md:py-10 min-h-screen">
      <div className="inline-block max-w-xl text-center justify-center">
        <h1 className={title()}>Shanty Seeker v2</h1>
      </div>

      <div className="w-full max-w-5xl px-4 flex flex-col gap-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4" onKeyDown={handleKeyDown}>
          <Input label="DNI" placeholder="Ingrese DNI" value={filters.dni} onValueChange={(val) => setFilters(prev => ({...prev, dni: val}))} variant="bordered" />
          <Input label="Nombres" placeholder="Ingrese Nombres" value={filters.nombres} onValueChange={(val) => setFilters(prev => ({...prev, nombres: val}))} variant="bordered" />
          <Input label="Apellido Paterno" placeholder="Paterno" value={filters.paterno} onValueChange={(val) => setFilters(prev => ({...prev, paterno: val}))} variant="bordered" />
          <Input label="Apellido Materno" placeholder="Materno" value={filters.materno} onValueChange={(val) => setFilters(prev => ({...prev, materno: val}))} variant="bordered" />
        </div>
        
        <div className="flex justify-center">
          <Button color="primary" isLoading={loading} onPress={handleSearch} className="w-full md:w-auto px-12">Buscar</Button>
        </div>

        {error && <div className="p-4 rounded-lg bg-danger-50 text-danger border border-danger-200 text-center">{error}</div>}

        <div className="flex flex-col gap-4 mt-4">
          {results.map((person, index) => (
            <Card key={person.dni || index} className="w-full" shadow="sm">
              <CardBody className="flex flex-col md:flex-row gap-6 p-4">
                <div className="flex-shrink-0 flex justify-center items-start w-32">
                   {person.foto ? (
                      <Image alt="Foto" className="object-cover rounded-medium" src={`data:image/jpeg;base64,${person.foto}`} width={128} height={128} />
                   ) : (
                     <div className="flex flex-col items-center gap-2 w-full">
                       <div className="w-24 h-24 bg-default-200 rounded-medium flex items-center justify-center text-4xl text-default-500">👤</div>
                       <Button size="sm" variant="flat" color="primary" className="w-full max-w-[120px]" isLoading={photoLoading[person.dni]} onPress={() => handleGetPhoto(person.dni)}>Obtener foto</Button>
                     </div>
                   )}
                </div>

                <div className="flex-grow grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2 text-sm">
                  <div className="col-span-1 md:col-span-2 mb-2">
                    <h3 className="text-xl font-bold text-primary">{person.nombres} {person.paterno} {person.materno}</h3>
                  </div>
                  <div className="flex flex-col gap-1">
                    <p><span className="font-semibold text-default-600">DNI:</span> {person.dni}</p>
                    <p><span className="font-semibold text-default-600">F. Nacimiento:</span> {person.fecha_nac}</p>
                    <p><span className="font-semibold text-default-600">Estado Civil:</span> {person.estado_civil}</p>
                  </div>
                  <div className="flex flex-col gap-1">
                    <p><span className="font-semibold text-default-600">Ubigeo:</span> {person.ubigeo_desc}</p>
                    <p><span className="font-semibold text-default-600">Dirección:</span> {person.direccion}</p>
                    <p><span className="font-semibold text-default-600">Padres:</span> {person.padre} / {person.madre}</p>
                  </div>
                </div>

                <div className="flex flex-row md:flex-col gap-2 justify-center md:justify-start border-t md:border-t-0 md:border-l border-divider pt-4 md:pt-0 md:pl-4 min-w-[140px]">
                   <Button size="sm" color="secondary" variant="flat" className="w-full" onPress={() => handleRipley(person)}>Ripley</Button>
                   <Button size="sm" color="danger" variant="flat" className="w-full" onPress={() => handlePdf(person)}>PDF Cupones</Button>
                   <Button size="sm" variant="flat" className="w-full">Ver más</Button>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      </div>

      {/* Ripley Modal */}
      <Modal isOpen={isOpen} onOpenChange={onOpenChange} size="3xl" scrollBehavior="inside">
        <ModalContent>
          {(onClose) => (
            <>
              <ModalHeader className="flex flex-col gap-1">
                Campañas Ripley - {selectedPerson?.nombres} {selectedPerson?.paterno}
              </ModalHeader>
              <ModalBody>
                {ripleyLoading ? (
                  <div className="flex justify-center p-8">Cargando datos de Ripley...</div>
                ) : ripleyData ? (
                  <div className="flex flex-col gap-6">
                    <div className="flex flex-col md:flex-row justify-between bg-default-100 p-4 rounded-xl gap-4">
                      <div>
                        <p className="text-sm text-default-500 font-medium">Campaña</p>
                        <p className="text-lg font-bold">{ripleyData.nombre}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm text-default-500 font-medium">Acumulado</p>
                        <p className="text-2xl font-bold text-success">S/ {ripleyData.acumulado}</p>
                      </div>
                    </div>

                    <div className="flex flex-col gap-8">
                      {ripleyData.promovars.map((promo, pIdx) => {
                         // Alternate simple color schemes for sections
                         const colors = [
                           { border: "border-primary", bg: "bg-primary-50", text: "text-primary", title: "Campaña Principal" },
                           { border: "border-secondary", bg: "bg-secondary-50", text: "text-secondary", title: "Campaña Adicional" },
                           { border: "border-success", bg: "bg-success-50", text: "text-success", title: "Bono Extra" },
                           { border: "border-warning", bg: "bg-warning-50", text: "text-warning", title: "Promoción Especial" },
                         ];
                         const theme = colors[pIdx % colors.length];

                         return (
                           <div key={promo.id} className={`flex flex-col gap-3 p-4 rounded-xl border-l-4 overflow-hidden ${theme.border} ${theme.bg}`}>
                             <h4 className={`font-bold text-lg ${theme.text}`}>
                               Opcion {pIdx + 1} - Valor S/ {promo.valor}
                             </h4>
                             <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                               {promo.cupones.map((cupone, cIdx) => (
                                 <Card key={`${promo.id}-${cIdx}`} className="border border-default-200 overflow-hidden" shadow="sm">
                                   <CardBody className="p-0 flex flex-col">
                                     {/* Top part with image and value */}
                                     <div className="aspect-[394/214] flex flex-row p-0 gap-4 items-center">
                                       <div className="w-full h-full flex-shrink-0 bg-transparent flex items-center justify-center">
                                          {/* Use promo image if available, else placeholder */}
                                          {promo.urL_IMAGEN ? (
                                            <Image 
                                              alt="Imagen Promoción" 
                                              src={promo.urL_IMAGEN} 
                                              className="w-full h-full object-cover"
                                            />
                                          ) : (
                                            <span className="text-2xl font-bold">{promo.valor}</span>
                                          )}
                                       </div>
                                     </div>
                                     
                                     <div className="border-t border-dashed border-default-300 my-1 relative">
                                        {/* Optional "cut" circles for ticket effect */}
                                        <div className="absolute -left-3 -top-3 w-6 h-6 rounded-full bg-content1" />
                                        <div className="absolute -right-3 -top-3 w-6 h-6 rounded-full bg-content1" />
                                     </div>

                                     {/* Bottom part with Barcode */}
                                     <div className="p-4 flex flex-col items-center justify-center bg-white">
                                       <Barcode 
                                         value={cupone.cuP_NUM_CUPON.toString()} 
                                         format="CODE128"
                                         width={1.5}
                                         height={40}
                                         fontSize={12}
                                         background="#ffffff"
                                       />
                                       <p className="text-[10px] text-default-400 mt-1">Emisión: {cupone.cuP_FEC_EMISION}</p>
                                     </div>
                                   </CardBody>
                                 </Card>
                               ))}
                             </div>
                           </div>
                         );
                      })}

                      {ripleyData.promovars.length === 0 && (
                        <p className="text-center text-default-400 py-4">No se encontraron cupones activos.</p>
                      )}
                    </div>
                    
                    <div className="text-xs text-default-400 italic">
                      Vigencia: {ripleyData.fechaInicioStr} al {ripleyData.fechaFinStr}
                    </div>
                  </div>
                ) : (
                  <div className="text-center p-8">No se pudo obtener información de campañas para este DNI.</div>
                )}
              </ModalBody>
              <ModalFooter>
                <Button color="primary" onPress={onClose}>Cerrar</Button>
              </ModalFooter>
            </>
          )}
        </ModalContent>
      </Modal>

      {/* PDF Cupones Modal */}
      <Modal isOpen={isPdfOpen} onOpenChange={onPdfOpenChange} size="5xl" scrollBehavior="inside">
        <ModalContent className="h-[90vh]">
          {(onClose) => (
            <>
              <ModalHeader>
                PDF Cupones
              </ModalHeader>
              <ModalBody className="p-0 overflow-hidden">
                <iframe 
                  src={pdfUrl} 
                  className="w-full h-full border-none" 
                  title="PDF Cupones"
                />
              </ModalBody>
              <ModalFooter>
                <Button color="danger" variant="light" onPress={onClose}>
                  Cerrar
                </Button>
              </ModalFooter>
            </>
          )}
        </ModalContent>
      </Modal>
    </section>
  );
}
