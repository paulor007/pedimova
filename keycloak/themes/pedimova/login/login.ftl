<#import "template.ftl" as layout>
<#import "icones.ftl" as icones>
<#--
  User and password. Keycloak checks them; the Pedimova screens never see
  the password. A wrong user or password gets one message for both, next to
  the fields, so the page does not tell which of the two was wrong.
-->
<#--
  The accounts of the public demonstration (ADR 0039), with a button that
  fills the form (resources/js/perfil.js). With a profile chosen, the styles
  leave only its account.
-->
<#macro contasDaDemonstracao senha>
    <section class="contas" aria-labelledby="contas-titulo">
        <h2 id="contas-titulo" class="nota-titulo">${msg("pedimovaDemoTitle")}</h2>
        <ul class="contas-lista">
            <#list [["administrador", "admin"], ["atendente", "atendente"], ["estoquista", "estoquista"], ["financeiro", "financeiro"]] as conta>
                <li class="conta" data-conta="${conta[0]}">
                    <span class="conta-dados">
                        ${msg("username")} <code>${conta[1]}</code><br>
                        ${msg("password")} <code>${senha}</code>
                    </span>
                    <button type="button" class="botao botao-secundario conta-usar"
                            data-usuario="${conta[1]}" data-senha="${senha}"
                            aria-label="${msg("pedimovaDemoUseAs", conta[1])}">${msg("pedimovaDemoUse")}</button>
                </li>
            </#list>
        </ul>
        <p class="nota-texto">${msg("pedimovaDemoText")}</p>
    </section>
</#macro>
<@layout.registrationLayout displayMessage=!messagesPerField.existsError('username','password'); section>
    <#if section = "header">
        <span data-perfil-titulo>${msg("loginAccountTitle")}</span>
    <#elseif section = "form">
        <p class="descricao">${msg("pedimovaLoginDescription")}</p>

        <#if realm.password>
            <#assign erro = messagesPerField.existsError('username','password')>

            <#if erro>
                <div id="erro-entrada" class="aviso aviso-error" role="alert">
                    <@icones.alerta/>
                    <span class="aviso-texto">${kcSanitize(messagesPerField.getFirstError('username','password'))?no_esc}</span>
                </div>
            </#if>

            <#if (properties.senhaDaDemonstracao!'')?has_content>
                <@contasDaDemonstracao senha=properties.senhaDaDemonstracao/>
            </#if>

            <form id="kc-form-login" class="formulario" action="${url.loginAction}" method="post">
                <#if !usernameHidden??>
                    <div class="campo">
                        <label for="username" class="campo-rotulo">${msg("username")}</label>
                        <input id="username" name="username" class="campo-entrada" type="text"
                               value="${(login.username!'')}" placeholder="${msg("pedimovaUsernamePlaceholder")}"
                               autocomplete="username" autocapitalize="none" spellcheck="false" dir="ltr"
                               required autofocus
                               <#if erro>aria-invalid="true" aria-describedby="erro-entrada"</#if>>
                    </div>
                </#if>

                <div class="campo">
                    <label for="password" class="campo-rotulo">${msg("password")}</label>
                    <input id="password" name="password" class="campo-entrada" type="password"
                           placeholder="${msg("pedimovaPasswordPlaceholder")}"
                           autocomplete="current-password" dir="ltr" required
                           <#if usernameHidden??>autofocus</#if>
                           <#if erro>aria-invalid="true" aria-describedby="erro-entrada"</#if>>
                </div>

                <div class="nota">
                    <@icones.chave/>
                    <div>
                        <p class="nota-titulo">${msg("pedimovaSecurityTitle")}</p>
                        <p class="nota-texto">${msg("pedimovaSecurityText")}</p>
                    </div>
                </div>

                <input type="hidden" id="id-hidden-input" name="credentialId" <#if auth.selectedCredential?has_content>value="${auth.selectedCredential}"</#if>>

                <button id="kc-login" name="login" class="botao botao-principal botao-bloco" type="submit"
                        data-enviando="${msg("pedimovaSubmitting")}">
                    <@icones.entrar/>
                    <span data-perfil-botao>${msg("doLogIn")}</span>
                </button>
            </form>
        </#if>
    </#if>
</@layout.registrationLayout>
