# Fase 5: navegación, búsqueda, vista global de acuerdos y tema de colores (diseño)

## Intención y por qué

El usuario se perdió al buscar proyectos y acuerdos ya creados. En la Fase 2, *Acuerdos* y *Proyectos* salieron del menú y quedaron como botones pequeños dentro de *Planes*. Las tarjetas de plan no dicen de qué proyecto vienen y no existe una búsqueda general. Esta fase busca que cualquier persona encuentre **en uno o dos clics** un proyecto, un plan o un acuerdo, y sepa **dónde está parada**.

Además se adopta un tema institucional con proporción **60 / 30 / 10**:

| Uso | Color | Proporción |
|---|---|---|
| Zafiro profundo `#13285A` | fondo general, barra superior, encabezados de vista y de modales | 60 % |
| Blanco perla `#ECEBE6` | tarjetas, tablas, formularios, columnas del tablero, paneles (donde se lee) | 30 % |
| Naranja brasa `#FF5A12` | botón principal de cada vista, opción activa del menú, foco del teclado, "hoy" en el calendario, conteos de vencidas | 10 % |

*Approaches:* el usuario eligió la opción **C** frente a A (solo regresar el menú) y B (menú, buscador, migas y planes más claros, sin rehacer *Acuerdos*). La C es la B más una vista *Acuerdos* rediseñada que muestra las tareas de todos los planes. Para el tema eligió el **zafiro como fondo** (no perla) y el perla claro `#ECEBE6`, porque el código original "ESCEBC" no era válido.

## Metas

1. **Menú:** Mis tareas · Planes · **Acuerdos** · **Proyectos** · Minutas · Gráficos (+ Usuarios y Catálogos).
   - *Proyectos* lo ven Administrador, Jefatura y Lector, con los mismos datos que hoy devuelve `listarProyectos_`. Solo el Administrador edita.
   - Cada proyecto tiene un botón **"Abrir plan"**.
   - El Operador no ve el menú *Proyectos*, porque hoy no tiene acceso a proyectos; encuentra los planes de proyecto en *Planes*.
2. **Buscador general** en la barra superior, en todas las vistas:
   - Empieza a buscar con 2 caracteres o más, esperando un momento mientras se escribe.
   - Muestra resultados agrupados en **Planes**, **Proyectos** y **Acuerdos/tareas**, máximo 6 por grupo, con "Ver todos los acuerdos que coinciden…", que abre *Acuerdos* con la búsqueda ya escrita.
   - Busca por ID, folio de minuta, título, descripción y nombre de proyecto o plan.
   - Respeta exactamente la visibilidad actual: `esAcuerdoVisible_`, `puedeVerPlan_` y `listarProyectos_`.
   - Se usa con el teclado: flechas, Enter y Escape.
3. **Migas de pan:**
   - En el tablero: *Planes › [Proyecto] Nombre del plan*.
   - En el detalle: *Planes › Plan › ID/Título*, o *Acuerdos › …* si se llegó desde Acuerdos.
   - Cada elemento es un enlace.
4. **Planes más claros:**
   - Un cuadro para filtrar por nombre.
   - Secciones **"Planes de proyectos"** y **"Otros planes"** (libres y "Acuerdos sin proyecto").
   - Las tarjetas de plan de proyecto muestran la insignia "Proyecto" y el nombre del proyecto.
   - Se quitan los botones "Todos los acuerdos" y "Proyectos" de esta vista, porque ya están en el menú.
5. **Acuerdos (vista global rediseñada):** tabla de **todas las tareas visibles de todos los planes**. Columnas:
   - ID/Folio
   - Título
   - **Plan** (punto de color y enlace al tablero)
   - Columna
   - Asignados
   - Prioridad
   - Estatus
   - Avance
   - Fecha límite
   - Acciones: ver y, para Administrador y Operador, editar

   Filtros:
   - **Texto**, que se puede llenar desde el buscador.
   - **Plan**
   - **Proyecto**
   - **Persona**, con la opción "Sin asignar".
   - **Estatus**
   - **Prioridad**
   - **Subdirección**
   - **Vencimiento**, con las mismas opciones que la Lista del plan.

   Los filtros se reflejan en el texto "N de M acuerdos" y se limpian con un botón. Se conserva el botón *Acuerdo individual*, y también el semáforo de vencidas, a punto de vencer y en tiempo.
6. **Mover a otro plan:** botón en el panel de la tarea.
   - Lo usan el Administrador y el Operador, y la tarea no debe estar cerrada si quien la mueve no es Administrador.
   - Destinos posibles: planes activos donde la persona puede crear tareas (Administrador, Propietario o Miembro) y la columna elegida.
   - Al mover:
     - se quitan las etiquetas del plan anterior;
     - se registra en el historial;
     - se valida la versión para detectar cambios de otra persona;
     - si el destino es el plan de un proyecto, la tarea toma ese `ID_Proyecto`; en otro tipo de plan conserva el proyecto que tenía.
7. **Tema:**
   - Variables CSS: `--zafiro`, `--zafiro-claro`, `--zafiro-oscuro`, `--perla`, `--perla-oscuro`, `--brasa`, `--brasa-oscuro`, `--texto-sobre-perla`, `--texto-sobre-zafiro` y `--texto-suave-sobre-zafiro`.
   - Colores de estado complementarios que no compiten con la brasa: éxito `#2E7D5B`, peligro `#C0392B`, advertencia `#E0A100`, información `#3D6FD1`.
   - Botones principales: fondo brasa con texto zafiro (el blanco sobre `#FF5A12` no alcanza 4.5:1).
   - Las gráficas usan la misma paleta.

## No-metas

- No se cambian permisos ni visibilidad; solo se exponen de otra forma.
- No hay modo claro u oscuro a elegir ni preferencias de tema por usuario.
- No se cambian las hojas de cálculo ni los formularios (salvo colores).

## Anti-metas (sería un fracaso aunque funcione)

- Que el buscador o la vista *Acuerdos* revelen algo que el usuario no ve hoy, aunque sea un conteo.
- Que se pierda alguna acción que hoy existe en *Acuerdos*: crear acuerdo individual, editar, ver detalle y filtrar por subdirección o jefatura.
- Que algún texto no alcance el contraste WCAG AA, es decir 4.5:1 para texto normal y 3:1 para texto grande y bordes de controles.

## Restricciones

- Las mismas de las fases anteriores: superficie pública fija (9 funciones), todo el HTML con `html\`\``, acciones en `obtenerAccionesCliente_()` con sesión, rol y validación por objeto, y pruebas con TDD.
- La búsqueda se hace en el servidor y reutiliza `tabla_` con caché por ejecución. No se envían al cliente datos que no vería.

## Lo que queda a criterio del implementador

- Maquetación exacta del desplegable del buscador y de las migas.
- Cómo se marcan en CSS los encabezados de vista que van sobre zafiro.
- Qué filtros existentes de *Acuerdos* se fusionan con los nuevos, sin perder ninguno.
