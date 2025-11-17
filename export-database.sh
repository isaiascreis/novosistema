#!/bin/bash

# ============================================
# SCRIPT DE EXPORTAÇÃO DO BANCO DE DADOS
# Mondial Turismo ERP
# ============================================

echo "🔍 Exportando banco de dados..."

# Verifica se as variáveis de ambiente estão configuradas
if [ -z "$DATABASE_URL" ]; then
    echo "❌ Erro: DATABASE_URL não configurado"
    echo "Configure a variável de ambiente DATABASE_URL antes de executar"
    exit 1
fi

# Extrai informações da DATABASE_URL
# Formato: postgresql://user:password@host:port/database
DB_INFO=$(echo $DATABASE_URL | sed 's|postgresql://||')
DB_USER=$(echo $DB_INFO | cut -d':' -f1)
DB_PASS=$(echo $DB_INFO | cut -d':' -f2 | cut -d'@' -f1)
DB_HOST=$(echo $DB_INFO | cut -d'@' -f2 | cut -d':' -f1)
DB_PORT=$(echo $DB_INFO | cut -d':' -f3 | cut -d'/' -f1)
DB_NAME=$(echo $DB_INFO | cut -d'/' -f2)

echo "📊 Informações do banco:"
echo "   Host: $DB_HOST"
echo "   Porta: $DB_PORT"
echo "   Banco: $DB_NAME"
echo "   Usuário: $DB_USER"
echo ""

# Nome do arquivo de saída
OUTPUT_FILE="database-export-$(date +%Y%m%d-%H%M%S).sql"

# Exporta o banco de dados
export PGPASSWORD=$DB_PASS
pg_dump -h $DB_HOST -p $DB_PORT -U $DB_USER -d $DB_NAME \
    --no-owner \
    --no-acl \
    --clean \
    --if-exists \
    --inserts \
    -f $OUTPUT_FILE

if [ $? -eq 0 ]; then
    echo "✅ Banco de dados exportado com sucesso!"
    echo "📁 Arquivo criado: $OUTPUT_FILE"
    echo ""
    echo "📦 Tamanho: $(ls -lh $OUTPUT_FILE | awk '{print $5}')"
    echo ""
    echo "Próximos passos:"
    echo "1. Baixe o arquivo: $OUTPUT_FILE"
    echo "2. No servidor de produção, acesse phpPgAdmin"
    echo "3. Execute o conteúdo deste arquivo SQL"
else
    echo "❌ Erro ao exportar banco de dados"
    exit 1
fi

unset PGPASSWORD
