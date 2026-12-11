# SentinelaIR (v1.0.0)
Sistema de Gestion y Respuesta a Incidentes de Ciberseguridad (ISO/IEC 27035).

## Requisitos Previos
- Node.js v20.x o superior (probado en v26.15.0)
- MySQL Server 8.0 o superior
- Git 2.x

## Instalacion y Configuracion
1. Clonar el repositorio:
   git clone https://github.com/trickyaurelis/sentinela-ir.git
   cd sentinela-ir
2. Instalar dependencias:
   npm install
3. Configurar variables de entorno copiando .env.example a .env:
   copy .env.example .env
4. Crear la base de datos e insertar datos base en MySQL:
   mysql -u root -p < DB/sentinelair_db.sql
5. Ejecutar pruebas automatizadas e iniciar el servidor:
   npm test
   npm start

## Notas de Version - v1.0.0
- Registro centralizado de incidentes (CU-02 / RF-01 a RF-03) con folio anual automatico INC-YYYY-XXXX y validacion RN-03.
- Consulta y filtrado multicriterio de incidentes (CU-07 / RF-09).
- Gestion de estados y bitacora inmutable de auditoria (CU-03, CU-06 / RF-04, RF-07).
- Pipeline de Integracion Continua automatizado con GitHub Actions.
