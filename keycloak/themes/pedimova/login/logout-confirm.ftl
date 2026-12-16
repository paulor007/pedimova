<#import "template.ftl" as layout>
<#-- The page of the base theme, without the inline script the realm's
     Content-Security-Policy forbids. -->
<@layout.registrationLayout; section>
    <#if section = "header">
        ${msg("logoutConfirmTitle")}
    <#elseif section = "form">
        <p class="descricao">${msg("logoutConfirmHeader")}</p>

        <form class="formulario" action="${url.logoutConfirmAction}" method="post">
            <input type="hidden" name="session_code" value="${logoutConfirm.code}">
            <button id="kc-logout" name="confirmLogout" class="botao botao-principal botao-bloco" type="submit">${msg("doLogout")}</button>
        </form>

        <#if !logoutConfirm.skipLink && (client.baseUrl)?has_content>
            <p class="descricao"><a href="${client.baseUrl}">${msg("backToApplication")}</a></p>
        </#if>
    </#if>
</@layout.registrationLayout>
