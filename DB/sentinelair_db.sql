-- ============================================================================
-- PROYECTO: SentinelaIR - Sistema de Gestión de Incidentes de Ciberseguridad
-- ACTIVIDAD 3: Diseño de Base de Datos Relacional y Diccionario de Datos
-- MOTOR SGBD: MySQL 8.0+ (InnoDB, utf8mb4_unicode_ci)
-- ALINEACIÓN: RF-01 a RF-14 | RNF-01 a RNF-12 | CU-01 a CU-11
-- ============================================================================

DROP DATABASE IF EXISTS sentinelair_db;
CREATE DATABASE sentinelair_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE sentinelair_db;

-- ----------------------------------------------------------------------------
-- 1. Tabla: rol (Catálogo de roles para control de acceso RBAC - RF-13)
-- ----------------------------------------------------------------------------
CREATE TABLE rol (
    id_rol INT UNSIGNED NOT NULL AUTO_INCREMENT,
    nombre_rol VARCHAR(40) NOT NULL,
    descripcion VARCHAR(200) NOT NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_rol PRIMARY KEY (id_rol),
    CONSTRAINT uq_rol_nombre UNIQUE (nombre_rol),
    CONSTRAINT chk_rol_activo CHECK (activo IN (0, 1))
) ENGINE=InnoDB COMMENT='Roles de seguridad del sistema (Administrador, Analista, Gerente/Consulta)';

-- ----------------------------------------------------------------------------
-- 2. Tabla: usuario (Cuentas de acceso, seguridad y bloqueo - RF-13, RF-14, RNF-02, RNF-04)
-- ----------------------------------------------------------------------------
CREATE TABLE usuario (
    id_usuario INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_rol INT UNSIGNED NOT NULL,
    nombre_completo VARCHAR(120) NOT NULL,
    correo VARCHAR(120) NOT NULL,
    password_hash VARCHAR(255) NOT NULL COMMENT 'Hash bcrypt (costo >= 12) o Argon2id',
    intentos_fallidos TINYINT UNSIGNED NOT NULL DEFAULT 0,
    bloqueado_hasta DATETIME NULL DEFAULT NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'Borrado lógico para preservar trazabilidad (RN-12)',
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_usuario PRIMARY KEY (id_usuario),
    CONSTRAINT uq_usuario_correo UNIQUE (correo),
    CONSTRAINT fk_usuario_rol FOREIGN KEY (id_rol)
        REFERENCES rol (id_rol)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT chk_usuario_activo CHECK (activo IN (0, 1))
) ENGINE=InnoDB COMMENT='Usuarios autenticados del sistema con control de intentos fallidos';

CREATE INDEX idx_usuario_rol ON usuario (id_rol);
CREATE INDEX idx_usuario_activo ON usuario (activo);

-- ----------------------------------------------------------------------------
-- 3. Tabla: tipo_incidente (Catálogo de clasificación de amenazas - RF-02, RF-14)
-- ----------------------------------------------------------------------------
CREATE TABLE tipo_incidente (
    id_tipo INT UNSIGNED NOT NULL AUTO_INCREMENT,
    nombre_tipo VARCHAR(60) NOT NULL,
    descripcion VARCHAR(200) NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_tipo_incidente PRIMARY KEY (id_tipo),
    CONSTRAINT uq_tipo_nombre UNIQUE (nombre_tipo),
    CONSTRAINT chk_tipo_activo CHECK (activo IN (0, 1))
) ENGINE=InnoDB COMMENT='Catálogo predefinido de categorías de incidentes de ciberseguridad';

-- ----------------------------------------------------------------------------
-- 4. Tabla: activo (Inventario de activos tecnológicos afectados - RF-01, RF-14)
-- ----------------------------------------------------------------------------
CREATE TABLE activo (
    id_activo INT UNSIGNED NOT NULL AUTO_INCREMENT,
    codigo_activo VARCHAR(40) NOT NULL,
    nombre_activo VARCHAR(120) NOT NULL,
    categoria VARCHAR(50) NOT NULL COMMENT 'Servidor, Base de Datos, Endpoint, Red, Aplicación Web, etc.',
    criticidad ENUM('Crítica', 'Alta', 'Media', 'Baja') NOT NULL DEFAULT 'Media',
    ip_o_ubicacion VARCHAR(100) NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_activo PRIMARY KEY (id_activo),
    CONSTRAINT uq_activo_codigo UNIQUE (codigo_activo),
    CONSTRAINT chk_activo_estado CHECK (activo IN (0, 1))
) ENGINE=InnoDB COMMENT='Catálogo de activos tecnológicos susceptibles de incidentes';

CREATE INDEX idx_activo_categoria ON activo (categoria);

-- ----------------------------------------------------------------------------
-- 5. Tabla: incidente (Entidad central del ciclo de vida - RF-01 a RF-05, RF-10)
-- ----------------------------------------------------------------------------
CREATE TABLE incidente (
    id_incidente INT UNSIGNED NOT NULL AUTO_INCREMENT,
    folio VARCHAR(20) NOT NULL COMMENT 'Identificador único legible ej. INC-2026-0001',
    id_tipo INT UNSIGNED NOT NULL,
    id_usuario_reporta INT UNSIGNED NOT NULL,
    id_usuario_responsable INT UNSIGNED NULL DEFAULT NULL,
    titulo VARCHAR(160) NOT NULL,
    descripcion TEXT NOT NULL,
    severidad ENUM('Crítico', 'Alto', 'Medio', 'Bajo') NOT NULL DEFAULT 'Medio',
    estado ENUM('Nuevo', 'En análisis', 'En contención', 'En erradicación', 'En recuperación', 'Cerrado') NOT NULL DEFAULT 'Nuevo',
    vector_origen VARCHAR(100) NOT NULL COMMENT 'Correo externo, Internet, Red interna, USB, etc.',
    reportante_nombre VARCHAR(120) NOT NULL,
    fecha_deteccion DATETIME NOT NULL,
    fecha_cierre DATETIME NULL DEFAULT NULL,
    acciones_contencion TEXT NULL,
    acciones_erradicacion TEXT NULL,
    acciones_recuperacion TEXT NULL,
    lecciones_aprendidas TEXT NULL COMMENT 'Obligatorio antes de pasar a estado Cerrado (RF-10)',
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT pk_incidente PRIMARY KEY (id_incidente),
    CONSTRAINT uq_incidente_folio UNIQUE (folio),
    CONSTRAINT fk_incidente_tipo FOREIGN KEY (id_tipo)
        REFERENCES tipo_incidente (id_tipo)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_incidente_reporta FOREIGN KEY (id_usuario_reporta)
        REFERENCES usuario (id_usuario)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_incidente_responsable FOREIGN KEY (id_usuario_responsable)
        REFERENCES usuario (id_usuario)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
) ENGINE=InnoDB COMMENT='Registro maestro de incidentes de ciberseguridad y su ciclo de vida';

-- Índices compuestos y simples para cumplir RNF-01 (consultas <= 3s con 10,000 registros)
CREATE INDEX idx_incidente_estado_severidad ON incidente (estado, severidad);
CREATE INDEX idx_incidente_fecha_deteccion ON incidente (fecha_deteccion);
CREATE INDEX idx_incidente_responsable ON incidente (id_usuario_responsable);
CREATE INDEX idx_incidente_tipo ON incidente (id_tipo);

-- ----------------------------------------------------------------------------
-- 6. Tabla: incidente_activo (Entidad asociativa N:M entre incidente y activo)
-- ----------------------------------------------------------------------------
CREATE TABLE incidente_activo (
    id_incidente INT UNSIGNED NOT NULL,
    id_activo INT UNSIGNED NOT NULL,
    impacto_detalle VARCHAR(200) NULL,
    registrado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_incidente_activo PRIMARY KEY (id_incidente, id_activo),
    CONSTRAINT fk_ia_incidente FOREIGN KEY (id_incidente)
        REFERENCES incidente (id_incidente)
        ON UPDATE CASCADE
        ON DELETE CASCADE,
    CONSTRAINT fk_ia_activo FOREIGN KEY (id_activo)
        REFERENCES activo (id_activo)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
) ENGINE=InnoDB COMMENT='Tabla asociativa que resuelve la relación N:M entre incidentes y activos afectados';

-- ----------------------------------------------------------------------------
-- 7. Tabla: evidencia (Custodia de archivos digitales y hash SHA-256 - RF-06)
-- ----------------------------------------------------------------------------
CREATE TABLE evidencia (
    id_evidencia INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_incidente INT UNSIGNED NOT NULL,
    id_usuario_subio INT UNSIGNED NOT NULL,
    nombre_archivo VARCHAR(255) NOT NULL,
    ruta_almacenamiento VARCHAR(500) NOT NULL,
    tipo_mime VARCHAR(80) NOT NULL,
    tamano_bytes BIGINT UNSIGNED NOT NULL,
    hash_sha256 CHAR(64) NOT NULL COMMENT 'Huella criptográfica SHA-256 para cadena de custodia',
    descripcion VARCHAR(255) NULL,
    subido_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_evidencia PRIMARY KEY (id_evidencia),
    CONSTRAINT fk_evidencia_incidente FOREIGN KEY (id_incidente)
        REFERENCES incidente (id_incidente)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_evidencia_usuario FOREIGN KEY (id_usuario_subio)
        REFERENCES usuario (id_usuario)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT chk_evidencia_tamano CHECK (tamano_bytes > 0 AND tamano_bytes <= 26214400)
) ENGINE=InnoDB COMMENT='Archivos probatorios adjuntos (máx. 25 MB) con verificación SHA-256';

CREATE INDEX idx_evidencia_incidente ON evidencia (id_incidente);

-- ----------------------------------------------------------------------------
-- 8. Tabla: bitacora_auditoria (Historial cronológico inmutable - RF-07, RNF-06)
-- ----------------------------------------------------------------------------
CREATE TABLE bitacora_auditoria (
    id_bitacora BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_incidente INT UNSIGNED NOT NULL,
    id_usuario INT UNSIGNED NOT NULL,
    tipo_evento ENUM('CREACION', 'CAMBIO_ESTADO', 'CAMBIO_SEVERIDAD', 'CAMBIO_TIPO', 'ASIGNACION', 'CARGA_EVIDENCIA', 'ACTUALIZACION_RESPUESTA', 'CIERRE') NOT NULL,
    descripcion_accion TEXT NOT NULL,
    valor_anterior VARCHAR(255) NULL,
    valor_nuevo VARCHAR(255) NULL,
    fecha_evento DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_bitacora_auditoria PRIMARY KEY (id_bitacora),
    CONSTRAINT fk_bitacora_incidente FOREIGN KEY (id_incidente)
        REFERENCES incidente (id_incidente)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT fk_bitacora_usuario FOREIGN KEY (id_usuario)
        REFERENCES usuario (id_usuario)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
) ENGINE=InnoDB COMMENT='Bitácora inmutable de auditoría cronológica por incidente';

CREATE INDEX idx_bitacora_incidente_fecha ON bitacora_auditoria (id_incidente, fecha_evento);

-- ----------------------------------------------------------------------------
-- 9. Tabla: notificacion_correo (Cola y registro de alertas SMTP - RF-04, RF-08)
-- ----------------------------------------------------------------------------
CREATE TABLE notificacion_correo (
    id_notificacion INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_incidente INT UNSIGNED NOT NULL,
    id_usuario_destinatario INT UNSIGNED NOT NULL,
    evento_disparador ENUM('CREACION_CRITICA_ALTA', 'ESCALAMIENTO_SEVERIDAD', 'ASIGNACION_RESPONSABLE', 'CIERRE_CRITICO_ALTO') NOT NULL,
    asunto VARCHAR(180) NOT NULL,
    estado_envio ENUM('PENDIENTE', 'ENVIADO', 'ERROR') NOT NULL DEFAULT 'PENDIENTE',
    detalle_error VARCHAR(255) NULL,
    creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    enviado_en DATETIME NULL DEFAULT NULL,
    CONSTRAINT pk_notificacion_correo PRIMARY KEY (id_notificacion),
    CONSTRAINT fk_notif_incidente FOREIGN KEY (id_incidente)
        REFERENCES incidente (id_incidente)
        ON UPDATE CASCADE
        ON DELETE CASCADE,
    CONSTRAINT fk_notif_usuario FOREIGN KEY (id_usuario_destinatario)
        REFERENCES usuario (id_usuario)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
) ENGINE=InnoDB COMMENT='Trazabilidad de notificaciones automáticas enviadas vía SMTP';

CREATE INDEX idx_notif_estado ON notificacion_correo (estado_envio);

-- ----------------------------------------------------------------------------
-- TRIGGERS DE INTEGRIDAD E INMUTABILIDAD (RNF-06 & RN-08)
-- ----------------------------------------------------------------------------
DELIMITER $$

CREATE TRIGGER trg_bitacora_no_update
BEFORE UPDATE ON bitacora_auditoria
FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Violación RNF-06: Los registros de bitacora_auditoria son inmutables y no pueden modificarse.';
END$$

CREATE TRIGGER trg_bitacora_no_delete
BEFORE DELETE ON bitacora_auditoria
FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Violación RNF-06: Los registros de bitacora_auditoria son inmutables y no pueden eliminarse.';
END$$

CREATE TRIGGER trg_incidente_validar_cierre
BEFORE UPDATE ON incidente
FOR EACH ROW
BEGIN
    IF NEW.estado = 'Cerrado' AND OLD.estado <> 'Cerrado' THEN
        IF NEW.id_usuario_responsable IS NULL THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Violación RN-08: No se puede cerrar un incidente sin analista responsable asignado.';
        END IF;
        IF NEW.lecciones_aprendidas IS NULL OR TRIM(NEW.lecciones_aprendidas) = '' THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Violación RF-10/RN-08: Debe documentar las lecciones aprendidas antes de cerrar el incidente.';
        END IF;
        IF NEW.fecha_cierre IS NULL THEN
            SET NEW.fecha_cierre = CURRENT_TIMESTAMP;
        END IF;
    END IF;
END$$

DELIMITER ;

-- ----------------------------------------------------------------------------
-- DATOS SEMILLA INICIALES (Catálogos base del sistema)
-- ----------------------------------------------------------------------------
INSERT INTO rol (nombre_rol, descripcion) VALUES
('Administrador', 'Control total del sistema, gestión de usuarios, roles y catálogos maestros.'),
('Analista', 'Registro, clasificación, atención técnica, carga de evidencias y cierre de incidentes.'),
('Gerente/Consulta', 'Visualización de dashboard ejecutivo, consulta de auditoría y exportación de reportes.');

INSERT INTO tipo_incidente (nombre_tipo, descripcion) VALUES
('Malware', 'Infección por código malicioso, ransomware, troyanos o spyware.'),
('Phishing', 'Suplantación de identidad o ingeniería social por correo o mensajería.'),
('Acceso no autorizado', 'Intrusión, compromiso de credenciales o escalamiento de privilegios.'),
('DDoS', 'Denegación de servicio distribuida que afecta disponibilidad de red o servicios.'),
('Fuga de datos', 'Exfiltración o exposición no autorizada de información confidencial.'),
('Otro', 'Eventos de seguridad que no encajan en las categorías anteriores.');
