package br.com.pedimova.masterdata.product.domain;

import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

/**
 * Spring Data writes the implementation: findById, count, findAll and the rest come from
 * the two interfaces. JpaSpecificationExecutor adds the queries built from filters at run
 * time.
 */
interface ProductRepository extends JpaRepository<Product, UUID>, JpaSpecificationExecutor<Product> {

}
