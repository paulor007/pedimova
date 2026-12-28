package br.com.pedimova.notification;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.library.Architectures.layeredArchitecture;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/*
 * The rules of the code organization (decision record 0007), checked on the
 * compiled classes. The layers talk through public classes, so the compiler
 * lets any class reach any other; these tests are what keeps them apart.
 * The packages are written in full: a pattern such as "..domain.." would
 * also take in Spring's own org.springframework.data.domain.
 */
class ArchitectureTests {

	private static JavaClasses classes;

	@BeforeAll
	static void importTheClassesOfTheService() {
		classes = new ClassFileImporter().withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
			.importPackages("br.com.pedimova.notification");
	}

	// api calls domain; infrastructure implements what domain declares; core
	// serves every layer and knows none.
	@Test
	void layersDependInOneDirection() {
		layeredArchitecture().consideringOnlyDependenciesInLayers()
			.layer("api")
			.definedBy("br.com.pedimova.notification.api..")
			.layer("domain")
			.definedBy("br.com.pedimova.notification.domain..")
			.layer("infrastructure")
			.definedBy("br.com.pedimova.notification.infrastructure..")
			.layer("core")
			.definedBy("br.com.pedimova.notification.core..")
			.whereLayer("api")
			.mayNotBeAccessedByAnyLayer()
			.whereLayer("domain")
			.mayOnlyBeAccessedByLayers("api", "infrastructure")
			.whereLayer("infrastructure")
			.mayNotBeAccessedByAnyLayer()
			.whereLayer("core")
			.mayOnlyBeAccessedByLayers("api", "domain", "infrastructure")
			.check(classes);
	}

	@Test
	void apiReachesTheDatabaseOnlyThroughServices() {
		noClasses().that()
			.resideInAPackage("br.com.pedimova.notification.api..")
			.should()
			.dependOnClassesThat()
			.resideInAPackage("br.com.pedimova.notification.domain.repository..")
			.because("the services hold the transactions and the rules of each operation")
			.check(classes);
	}

	@Test
	void domainKnowsNothingOfHttpNorOfMail() {
		noClasses().that()
			.resideInAPackage("br.com.pedimova.notification.domain..")
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("org.springframework.web..", "org.springframework.http..", "org.springframework.mail..",
					"jakarta.mail..")
			.because("statuses belong to the api layer, and messages to the infrastructure")
			.check(classes);
	}

}
